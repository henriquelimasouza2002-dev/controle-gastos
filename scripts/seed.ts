import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting database seed...');

  // Create test user john@doe.com with admin privileges
  const hashedPasswordJohn = await bcrypt.hash('johndoe123', 10);
  
  const testUser = await prisma.user.upsert({
    where: { email: 'john@doe.com' },
    update: {},
    create: {
      email: 'john@doe.com',
      name: 'John Doe',
      password: hashedPasswordJohn,
    },
  });

  console.log('Test user created:', testUser.email);

  // Create test@email.com user for automated tests
  const hashedPasswordTest = await bcrypt.hash('password123', 10);
  
  const testUser2 = await prisma.user.upsert({
    where: { email: 'test@email.com' },
    update: {},
    create: {
      email: 'test@email.com',
      name: 'Test User',
      password: hashedPasswordTest,
    },
  });

  console.log('Test user 2 created:', testUser2.email);

  // Default categories for both test users
  const defaultCategories = [
    // Expense categories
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
    // Income categories
    'Salário',
    'Investimentos',
    'Freelance',
    'Bônus',
    'Renda Extra',
  ];

  // Create categories for john@doe.com
  for (const categoryName of defaultCategories) {
    await prisma.category.upsert({
      where: {
        userId_name: {
          userId: testUser.id,
          name: categoryName,
        },
      },
      update: {},
      create: {
        name: categoryName,
        userId: testUser.id,
      },
    });
  }

  console.log(`Created ${defaultCategories.length} default categories for john@doe.com`);

  // Create categories for test@email.com
  for (const categoryName of defaultCategories) {
    await prisma.category.upsert({
      where: {
        userId_name: {
          userId: testUser2.id,
          name: categoryName,
        },
      },
      update: {},
      create: {
        name: categoryName,
        userId: testUser2.id,
      },
    });
  }

  console.log(`Created ${defaultCategories.length} default categories for test@email.com`);

  // Create some sample transactions for demo purposes
  const categories = await prisma.category.findMany({
    where: { userId: testUser.id },
  });

  const salarioCategory = categories.find(c => c.name === 'Salário');
  const alimentacaoCategory = categories.find(c => c.name === 'Alimentação');
  const transporteCategory = categories.find(c => c.name === 'Transporte');

  if (salarioCategory) {
    await prisma.transaction.create({
      data: {
        userId: testUser.id,
        categoryId: salarioCategory.id,
        description: 'Salário Mensal',
        amount: 5000,
        type: 'INCOME',
        date: new Date('2026-02-01'),
      },
    });
  }

  if (alimentacaoCategory) {
    await prisma.transaction.create({
      data: {
        userId: testUser.id,
        categoryId: alimentacaoCategory.id,
        description: 'Supermercado',
        amount: 350.50,
        type: 'EXPENSE',
        date: new Date('2026-02-05'),
      },
    });

    await prisma.transaction.create({
      data: {
        userId: testUser.id,
        categoryId: alimentacaoCategory.id,
        description: 'Restaurante',
        amount: 85.00,
        type: 'EXPENSE',
        date: new Date('2026-02-10'),
      },
    });
  }

  if (transporteCategory) {
    await prisma.transaction.create({
      data: {
        userId: testUser.id,
        categoryId: transporteCategory.id,
        description: 'Combustível',
        amount: 200.00,
        type: 'EXPENSE',
        date: new Date('2026-02-08'),
      },
    });
  }

  console.log('Sample transactions created');
  console.log('Database seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('Error seeding database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
