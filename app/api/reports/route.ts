import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    const where: any = { userId: session.user.id };

    if (startDate || endDate) {
      where.date = {};
      if (startDate) {
        where.date.gte = new Date(startDate);
      }
      if (endDate) {
        where.date.lte = new Date(endDate);
      }
    }

    // Get all transactions in the period
    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        category: true,
      },
    });

    // Calculate totals
    const totalIncome = transactions
      .filter((t) => t.type === 'INCOME')
      .reduce((sum, t) => sum + t.amount, 0);

    const totalExpense = transactions
      .filter((t) => t.type === 'EXPENSE')
      .reduce((sum, t) => sum + t.amount, 0);

    const balance = totalIncome - totalExpense;

    // Group by category for expenses
    const expensesByCategory: Record<string, { name: string; total: number }> = {};
    
    transactions
      .filter((t) => t.type === 'EXPENSE')
      .forEach((t) => {
        const categoryName = t.category?.name ?? 'Sem Categoria';
        if (!expensesByCategory[categoryName]) {
          expensesByCategory[categoryName] = { name: categoryName, total: 0 };
        }
        expensesByCategory[categoryName].total += t.amount;
      });

    // Group by category for income
    const incomeByCategory: Record<string, { name: string; total: number }> = {};
    
    transactions
      .filter((t) => t.type === 'INCOME')
      .forEach((t) => {
        const categoryName = t.category?.name ?? 'Sem Categoria';
        if (!incomeByCategory[categoryName]) {
          incomeByCategory[categoryName] = { name: categoryName, total: 0 };
        }
        incomeByCategory[categoryName].total += t.amount;
      });

    // Group by month
    const monthlyData: Record<string, { month: string; income: number; expense: number }> = {};
    
    transactions.forEach((t) => {
      const monthKey = t.date.toISOString().substring(0, 7); // YYYY-MM
      if (!monthlyData[monthKey]) {
        monthlyData[monthKey] = { month: monthKey, income: 0, expense: 0 };
      }
      if (t.type === 'INCOME') {
        monthlyData[monthKey].income += t.amount;
      } else {
        monthlyData[monthKey].expense += t.amount;
      }
    });

    // Calculate cumulative balance over time
    const sortedMonths = Object.keys(monthlyData).sort();
    let cumulativeBalance = 0;
    const balanceOverTime = sortedMonths.map((month) => {
      const data = monthlyData[month];
      cumulativeBalance += data.income - data.expense;
      return {
        month,
        balance: cumulativeBalance,
      };
    });

    return NextResponse.json({
      summary: {
        totalIncome,
        totalExpense,
        balance,
      },
      expensesByCategory: Object.values(expensesByCategory),
      incomeByCategory: Object.values(incomeByCategory),
      monthlyComparison: Object.values(monthlyData).sort((a, b) => a.month.localeCompare(b.month)),
      balanceOverTime,
    });
  } catch (error) {
    console.error('Erro ao gerar relatório:', error);
    return NextResponse.json(
      { error: 'Erro ao gerar relatório' },
      { status: 500 }
    );
  }
}