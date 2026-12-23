import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const departments = [
  ['CSE', 'Computer Science and Engineering'],
  ['ISE', 'Information Science and Engineering'],
  ['ECE', 'Electronics and Communication Engineering'],
  ['ME', 'Mechanical Engineering'],
  ['CV', 'Civil Engineering'],
];

async function main() {
  for (const [code, name] of departments) {
    await prisma.department.upsert({ where: { code }, update: { name }, create: { code, name } });
  }
  console.log('Departments added');
}

main().finally(() => prisma.$disconnect());