import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import { chromium } from 'playwright';

type SyncJob = {tenantId:string;shopId:string;approvedUrl:string;authorizationId:string};
const redis = new IORedis(process.env.REDIS_URL || 'redis://localhost:6379',{maxRetriesPerRequest:null});
new Worker<SyncJob>('shop-sync', async job => {
  const {tenantId,shopId,approvedUrl,authorizationId}=job.data;
  if (!tenantId || !shopId || !authorizationId) throw new Error('Missing scoped authorization');
  const parsed=new URL(approvedUrl);
  if (parsed.protocol!=='https:' || parsed.hostname!=='fxg.jinritemai.com') throw new Error('URL is not an approved merchant page');
  const browser=await chromium.launch({headless:true});
  try { const context=await browser.newContext(); const page=await context.newPage(); await page.goto(parsed.toString(),{waitUntil:'domcontentloaded'}); const title=await page.title(); return {status:'AWAITING_MERCHANT_LOGIN',title,tenantId,shopId}; } finally { await browser.close(); }
},{connection:redis,concurrency:1});
