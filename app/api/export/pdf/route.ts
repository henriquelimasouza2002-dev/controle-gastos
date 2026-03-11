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

    // Calculate totals
    const totalIncome = transactions
      .filter((t) => t.type === 'INCOME')
      .reduce((sum, t) => sum + t.amount, 0);

    const totalExpense = transactions
      .filter((t) => t.type === 'EXPENSE')
      .reduce((sum, t) => sum + t.amount, 0);

    const balance = totalIncome - totalExpense;

    // Create HTML for PDF
    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 40px;
            color: #333;
          }
          h1 {
            color: #2563eb;
            border-bottom: 3px solid #2563eb;
            padding-bottom: 10px;
          }
          .summary {
            background: #f3f4f6;
            padding: 20px;
            border-radius: 8px;
            margin: 20px 0;
          }
          .summary-item {
            display: flex;
            justify-content: space-between;
            margin: 10px 0;
            font-size: 18px;
          }
          .balance {
            font-weight: bold;
            font-size: 24px;
            color: ${balance >= 0 ? '#10b981' : '#ef4444'};
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 20px;
          }
          th {
            background: #2563eb;
            color: white;
            padding: 12px;
            text-align: left;
          }
          td {
            padding: 10px;
            border-bottom: 1px solid #e5e7eb;
          }
          tr:hover {
            background: #f9fafb;
          }
          .income {
            color: #10b981;
          }
          .expense {
            color: #ef4444;
          }
        </style>
      </head>
      <body>
        <h1>Relatório de Transações</h1>
        
        <div class="summary">
          <div class="summary-item">
            <span>Total de Receitas:</span>
            <span class="income">R$ ${totalIncome.toFixed(2).replace('.', ',')}</span>
          </div>
          <div class="summary-item">
            <span>Total de Despesas:</span>
            <span class="expense">R$ ${totalExpense.toFixed(2).replace('.', ',')}</span>
          </div>
          <div class="summary-item">
            <span>Saldo:</span>
            <span class="balance">R$ ${balance.toFixed(2).replace('.', ',')}</span>
          </div>
        </div>

        <h2>Transações</h2>
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Descrição</th>
              <th>Categoria</th>
              <th>Tipo</th>
              <th>Valor</th>
            </tr>
          </thead>
          <tbody>
            ${transactions
              .map(
                (t) => `
              <tr>
                <td>${new Date(t.date).toLocaleDateString('pt-BR')}</td>
                <td>${t.description}</td>
                <td>${t.category?.name ?? ''}</td>
                <td class="${t.type === 'INCOME' ? 'income' : 'expense'}">
                  ${t.type === 'INCOME' ? 'Receita' : 'Despesa'}
                </td>
                <td class="${t.type === 'INCOME' ? 'income' : 'expense'}">
                  R$ ${t.amount.toFixed(2).replace('.', ',')}
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </body>
      </html>
    `;

    // Call HTML2PDF API
    const createResponse = await fetch(
      'https://apps.abacus.ai/api/createConvertHtmlToPdfRequest',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          deployment_token: process.env.ABACUSAI_API_KEY,
          html_content: html,
          pdf_options: {
            format: 'A4',
            print_background: true,
          },
        }),
      }
    );

    if (!createResponse.ok) {
      const error = await createResponse.json().catch(() => ({ error: 'Falha ao criar requisição de PDF' }));
      return NextResponse.json({ success: false, error: error.error }, { status: 500 });
    }

    const { request_id } = await createResponse.json();
    if (!request_id) {
      return NextResponse.json(
        { success: false, error: 'ID da requisição não retornado' },
        { status: 500 }
      );
    }

    // Poll for status
    const maxAttempts = 300;
    let attempts = 0;

    while (attempts < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, 1000));

      const statusResponse = await fetch(
        'https://apps.abacus.ai/api/getConvertHtmlToPdfStatus',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            request_id: request_id,
            deployment_token: process.env.ABACUSAI_API_KEY,
          }),
        }
      );

      const statusResult = await statusResponse.json();
      const status = statusResult?.status ?? 'FAILED';
      const result = statusResult?.result ?? null;

      if (status === 'SUCCESS') {
        if (result?.result) {
          const pdfBuffer = Buffer.from(result.result, 'base64');
          return new NextResponse(pdfBuffer, {
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': 'attachment; filename="relatorio.pdf"',
            },
          });
        } else {
          return NextResponse.json(
            { success: false, error: 'PDF gerado mas sem dados' },
            { status: 500 }
          );
        }
      } else if (status === 'FAILED') {
        const errorMsg = result?.error ?? 'Geração de PDF falhou';
        return NextResponse.json({ success: false, error: errorMsg }, { status: 500 });
      }

      attempts++;
    }

    return NextResponse.json(
      { success: false, error: 'Tempo esgotado na geração do PDF' },
      { status: 500 }
    );
  } catch (error) {
    console.error('Erro ao exportar PDF:', error);
    return NextResponse.json(
      { error: 'Erro ao exportar PDF' },
      { status: 500 }
    );
  }
}