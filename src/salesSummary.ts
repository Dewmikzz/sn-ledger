import { deriveLedger, salesFigures, type LedgerData, type OperatorId } from './domain';

export function estimateGrossProfit(sales: number): number {
  return Number((BigInt(sales)*7n+50n)/100n);
}

export function summarizeSales(data:LedgerData,from:string,to:string,route:string,operator:string,ledger=deriveLedger(data)){
  const shops=new Map(data.shops.map(s=>[s.id,s]));
  const matches=(shopId:string,operatorId:OperatorId)=> (!route||shops.get(shopId)?.route===route)&&(!operator||operatorId===operator);
  const totals=new Map<string,{sales:number,saleCash:number,collectionCash:number,newCredit:number,salesCheques:number}>();
  const bucket=(date:string)=>{
    if(!totals.has(date))totals.set(date,{sales:0,saleCash:0,collectionCash:0,newCredit:0,salesCheques:0});
    return totals.get(date)!;
  };
  let count=0;
  for(const invoice of ledger.invoices){
    if(invoice.date<from||invoice.date>to||!matches(invoice.shopId,invoice.operatorId))continue;
    const day=bucket(invoice.date);
    day.sales+=invoice.total;
    day.saleCash+=invoice.cash;
    day.newCredit+=invoice.initialCredit;
    day.salesCheques+=invoice.chequeTotal;
    count++;
  }
  for(const entry of ledger.events){
    if(entry.kind!=='collection'||ledger.statuses[entry.id]?.status!=='applied'||entry.date<from||entry.date>to||!matches(entry.shopId,entry.operatorId))continue;
    bucket(entry.date).collectionCash+=entry.cash;
  }
  if(!route&&!operator)for(const date of ledger.dailySales.keys())if(date>=from&&date<=to)bucket(date);
  let reviewDays=0;
  const days=[...totals].sort(([a],[b])=>a.localeCompare(b)).map(([date,day])=>{
    const figures=salesFigures(day.sales,day.saleCash,route||operator?undefined:ledger.dailySales.get(date));
    if(figures.salesTotalTooLow)reviewDays++;
    return [date,{...day,sales:figures.invoiceValue,saleCash:figures.cashFromInvoices,cash:figures.cashFromInvoices+day.collectionCash}] as const;
  });
  const sales=days.reduce((sum,[,day])=>sum+day.sales,0);
  const cash=days.reduce((sum,[,day])=>sum+day.cash,0);
  const saleCash=days.reduce((sum,[,day])=>sum+day.saleCash,0);
  const salesCheques=days.reduce((sum,[,day])=>sum+day.salesCheques,0);
  const newCredit=days.reduce((sum,[,day])=>sum+day.newCredit,0);
  return {sales,cash,saleCash,salesCheques,newCredit,count,reviewDays,profit:estimateGrossProfit(sales),days};
}

export function calendarMonth(date: string) {
  const from = date.slice(0,7)+'-01';
  const end = new Date(from+'T12:00:00Z');
  const label = new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(end);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  return {from,to:end.toISOString().slice(0,10),label};
}
