import { NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** data/graphs.json ships in the repo: the two SERV Graph Sharding graphs Lifeboat runs, step by step. */
export async function GET() {
  try {
    return NextResponse.json({ available: true, ...JSON.parse(await fs.readFile(path.resolve(process.cwd(), '../data/graphs.json'), 'utf8')) });
  } catch {
    return NextResponse.json({ available: false });
  }
}
