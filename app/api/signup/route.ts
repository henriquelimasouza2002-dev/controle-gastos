import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const { email, password, name } = await request.json();

    if (!email || !password || !name) {
      return NextResponse.json(
        { error: 'Todos os campos são obrigatórios' },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: 'Email já cadastrado' },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name,
      },
    });

    // Create default categories for new user
    const defaultCategories = [
      'Alimentação',
      'Transporte',
      'Saúde',
      'Lazer',
      'Moradia',
      'Educação',
      'Vestuário',
      'Compras',
      'Contas',
      'Outros',
      'Salário',
      'Investimentos',
      'Freelance',
      'Bônus',
      'Renda Extra',
    ];

    await prisma.category.createMany({
      data: defaultCategories.map((categoryName) => ({
        name: categoryName,
        userId: user.id,
      })),
    });

    return NextResponse.json(
      { message: 'Usuário criado com sucesso', userId: user.id },
      { status: 201 }
    );
  } catch (error) {
    console.error('Erro no cadastro:', error);
    return NextResponse.json(
      { error: 'Erro ao criar usuário' },
      { status: 500 }
    );
  }
}