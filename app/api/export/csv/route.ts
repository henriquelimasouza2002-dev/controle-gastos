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

    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        category: true,
      },
      orderBy: { date: 'desc' },
    });

    // Create CSV content
    const headers = 'Data,Descrição,Categoria,Tipo,Valor\n';
    const rows = transactions
      .map((t) => {
        const date = new Date(t.date).toLocaleDateString('pt-BR');
        const description = `"${t.description}"`;
        const category = `"${t.category?.name ?? ''}"`;
        const type = t.type === 'INCOME' ? 'Receita' : 'Despesa';
        const amount = t.amount.toFixed(2).replace('.', ',');
        return `${date},${description},${category},${type},${amount}`;
      })
      .join('\n');

    const csv = headers + rows;

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="transacoes.csv"',
      },
    });
  } catch (error) {
    console.error('Erro ao exportar CSV:', error);
    return NextResponse.json(
      { error: 'Erro ao exportar CSV' },
      { status: 500 }
    );
  }
}