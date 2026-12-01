import {useMemo,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {printThermalSlip,type RollWidth} from './thermalPrint';
import {ArrowRight,Banknote,BarChart3,Boxes,CalendarDays,ChartPie,ChevronRight,CreditCard,FileText,Printer,Store,Wallet} from 'lucide-react';
import {businessDate,money,addDays} from './domain';
import type {DailyReport,LedgerData} from './domain';

import { calendarMonth, estimateGrossProfit, summarizeSales } from './salesSummary';
export { calendarMonth, estimateGrossProfit, summarizeSales } from './salesSummary';

const periods = [{value:'month',label:'Month'},{value:1,label:'Day'},{value:7,label:'7 days'},{value:30,label:'30 days'},{value:'custom',label:'Custom'}] as const;
type Period = (typeof periods)[number]['value'];

function shortDate(date: string) {
  return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'Asia/Colombo'}).format(new Date(date+'T12:00:00Z'));
}

export function SalesDashboard({data,date,route,warning,onAdd,onNavigate}:{data:LedgerData;date:string;route:string;warning:string;onAdd:()=>void;onNavigate:(page:'shops'|'cheques'|'stock'|'reports')=>void}){
  const [period,setPeriod]=useState<Period>('month');
  const [selectedBar,setSelectedBar]=useState('');
  const [mobileChart,setMobileChart]=useState<'trend'|'breakdown'>('trend');
  const month=calendarMonth(date);
  const [customFrom,setCustomFrom]=useState(month.from);
  const [customTo,setCustomTo]=useState(date);
  const from=period==='month'?month.from:period==='custom'?customFrom:addDays(date,1-period);
  const to=period==='month'?month.to:period==='custom'?customTo:date;
  const valid=Boolean(from&&to&&from<=to);
  const result=useMemo(()=>summarizeSales(data,from,to,route,''),[data,from,to,route]);
  const dayCount=valid?Math.round((Date.parse(to)-Date.parse(from))/86400000)+1:0;
  const groupSize=Math.max(1,Math.ceil(dayCount/31));
  const amounts=Array.from({length:Math.ceil(dayCount/groupSize)},()=>0);
  for(const [day,figures] of result.days){
    const index=Math.floor((Date.parse(day)-Date.parse(from))/86400000/groupSize);
    if(index>=0&&index<amounts.length)amounts[index]+=figures.sales;
  }
  const chartPoints=amounts.map((sales,index)=>{
    const start=addDays(from,index*groupSize);
    const end=addDays(from,Math.min((index+1)*groupSize,dayCount)-1);
    return {date:start,label:start===end?shortDate(start):shortDate(start)+' – '+shortDate(end),sales};
  });
  const recordedPoints=chartPoints.filter(point=>point.sales>0);
  const activeBar=recordedPoints.find(point=>point.date===selectedBar) ?? recordedPoints.at(-1);
  const highest=chartPoints.reduce((max,point)=>Math.max(max,point.sales),1);
  const axisLabels=valid?[from,...(dayCount>7?[addDays(from,Math.floor((dayCount-1)/2))]:[]),...(from===to?[]:[to])]:[];
  const mix=[
    {label:'Cash from sales',value:result.saleCash,color:'var(--dashboard-mint)'},
    {label:'Cheques from sales',value:result.salesCheques,color:'var(--dashboard-orange)'},
    {label:'New credit',value:result.newCredit,color:'var(--dashboard-slate)'},
  ];
  const cashAngle=result.sales?result.saleCash/result.sales*100:0;
  const chequeAngle=result.sales?(result.saleCash+result.salesCheques)/result.sales*100:0;
  const split=result.sales?`conic-gradient(var(--dashboard-mint) 0 ${cashAngle}%, var(--dashboard-orange) ${cashAngle}% ${chequeAngle}%, var(--dashboard-slate) ${chequeAngle}% 100%)`:undefined;

  return <section className="sales-dashboard" aria-label="Sales dashboard">
    <div className="dashboard-heading">
      <div className="dashboard-heading-text">
        <h2>Sales overview</h2>
        {valid&&<p className="dashboard-period-label">{period==='month'?month.label:from===to?shortDate(to):shortDate(from)+' – '+shortDate(to)} <span aria-hidden="true">·</span> {route||'All routes'}</p>}
      </div>
      <div className="dashboard-periods" role="group" aria-label="Dashboard period">
      {periods.map(option=><button key={option.value} type="button" aria-pressed={period===option.value} onClick={()=>setPeriod(option.value)}>{option.label}</button>)}
      </div>
      <button type="button" className="sales-entry" onClick={onAdd}>Record sales <ArrowRight size={16}/></button>
    </div>
    {period==='custom'&&<div className="dashboard-dates">
      <label className="field">From<input type="date" value={customFrom} onChange={event=>setCustomFrom(event.target.value)}/></label>
      <label className="field">Through<input type="date" value={customTo} onChange={event=>setCustomTo(event.target.value)}/></label>
    </div>}
    {!valid?<p role="alert">Choose a valid date range.</p>:<>
      {warning&&<p className="dashboard-status"><span/>{warning}</p>}
      {result.reviewDays>0&&<p role="alert" className="notice amber">{result.reviewDays} daily sales {result.reviewDays===1?'total needs':'totals need'} review. Those days show recorded invoice figures.</p>}
      <div className="dashboard-board" data-chart={mobileChart}>
        <div className="dashboard-metrics">
          <SummaryMetric title="Total sales" icon={<BarChart3 size={17}/>} value={result.sales} detail={route?'Itemized sales':result.count+(result.count===1?' itemized invoice':' itemized invoices')}/>
          <SummaryMetric title="Est. gross profit" icon={<ChartPie size={17}/>} value={result.profit} detail="7% of sales"/>
          <SummaryMetric title="Cash collected" icon={<Wallet size={17}/>} value={result.cash} detail={money(result.cash-result.saleCash)+' from old balances'}/>
          <SummaryMetric title="New credit" icon={<Banknote size={17}/>} value={result.newCredit}/>
        </div>
        <div className="dashboard-chart-views" role="group" aria-label="Sales chart view">
          <button type="button" aria-pressed={mobileChart==='trend'} onClick={()=>setMobileChart('trend')}>Sales trend</button>
          <button type="button" aria-pressed={mobileChart==='breakdown'} onClick={()=>setMobileChart('breakdown')}>Sales breakdown</button>
        </div>
        <section className="dashboard-panel dashboard-trend-card">
          <div className="dashboard-panel-heading"><div><h3>Sales trend</h3><p>{groupSize>1?'Grouped sales totals in LKR':'Daily totals in LKR'}</p></div><span className="dashboard-icon"><BarChart3 size={18}/></span></div>
          {activeBar?<>
            <div className="dashboard-chart-reading">
              <strong aria-live="polite">{money(activeBar.sales)}</strong>
              <select aria-label="Inspect sales on a date" value={activeBar.date} onChange={event=>setSelectedBar(event.target.value)}>
                {recordedPoints.map(point=><option key={point.date} value={point.date}>{point.label}</option>)}
              </select>
            </div>
            <div className="dashboard-trend" role="group" aria-label="Sales chart">
              <div className="dashboard-scale" aria-hidden="true"><span>{money(highest)}</span><span>0</span></div>
              <div className="dashboard-plot">
                <div className="dashboard-columns" style={{gridTemplateColumns:`repeat(${chartPoints.length}, minmax(0, 1fr))`}}>
                  {chartPoints.map(point=><div
                    className="dashboard-bar-slot"
                    data-selected={point.date===activeBar.date}
                    key={point.date}
                    title={`${point.label} · ${money(point.sales)}`}
                    aria-label={`${point.label}: ${money(point.sales)}`}
                    role="img"
                  >
                    <span className="dashboard-bar" style={{height:`${point.sales/highest*100}%`}}/>
                  </div>)}
                </div>
                <div className="dashboard-axis" aria-hidden="true">{axisLabels.map(day=><span key={day}>{shortDate(day)}</span>)}</div>
              </div>
            </div>
          </>:<p className="dashboard-empty"><CalendarDays size={21}/>No sales recorded for these dates.</p>}
        </section>
        <section className="dashboard-panel dashboard-breakdown">
          <div className="dashboard-panel-heading"><div><h3>Sales breakdown</h3><p>Cash, cheques, and credit</p></div><span className="dashboard-icon"><ChartPie size={18}/></span></div>
          <div className="dashboard-mix">
            {result.sales>0&&<span className="sr-only">Cash accounts for {Math.round(cashAngle)} percent of sales.</span>}
            <div className="dashboard-donut" style={split?{background:split}:undefined} aria-hidden="true"><span>{result.sales>0?<><strong>{Math.round(cashAngle)}%</strong><small>Cash share</small></>:<small>No sales</small>}</span></div>
            <ul>{mix.map(item=><li key={item.label}><span style={{background:item.color}}/><span>{item.label}</span><strong>{money(item.value)}</strong></li>)}</ul>
          </div>
        </section>
          <nav className="dashboard-shortcuts" aria-label="Ledger shortcuts">
            <button type="button" onClick={()=>onNavigate('shops')}><span><Store size={20}/></span>Shops</button>
            <button type="button" onClick={()=>onNavigate('cheques')}><span><CreditCard size={20}/></span>Cheques</button>
            <button type="button" onClick={()=>onNavigate('stock')}><span><Boxes size={20}/></span>Stock</button>
            <button type="button" onClick={()=>onNavigate('reports')}><span><FileText size={20}/></span>Reports</button>
          </nav>
        <section className="stock-feature">
          <span className="stock-feature-icon"><Boxes size={25}/></span>
          <h3>Warehouse &amp; Lorry</h3>
          <p>Check both stock balances and record a load.</p>
          <button type="button" onClick={()=>onNavigate('stock')}>Open inventory <ChevronRight size={16}/></button>
        </section>
      </div>
    </>}
  </section>;
}

function SummaryMetric({title,icon,value,detail}:{title:string;icon:ReactNode;value:number;detail?:string}) {
  return <section className="dashboard-metric">
    <h3><span className="dashboard-icon">{icon}</span>{title}</h3>
    <strong>{money(value)}</strong>
    {detail&&<small>{detail}</small>}
  </section>;
}

type ThermalProps = {report:DailyReport;agency:string;route:string;warning:string};

export function printThermalReport(width:RollWidth='80'){
  printThermalSlip(document.querySelector<HTMLElement>('[data-daily-thermal-source]'), width);
}

export function ThermalPrintSource(props:ThermalProps){
  return createPortal(<div className="thermal-print-source" data-daily-thermal-source aria-hidden="true"><ThermalSlip {...props} width="80"/></div>,document.body);
}

export function ThermalReport(props:ThermalProps){
  const [width,setWidth]=useState<RollWidth>('80');
  return <>
    <div className="modal-body thermal-body">
      <div className="thermal-options">
        <label className="field">Paper roll<select value={width} onChange={event=>setWidth(event.target.value==='58'?'58':'80')}><option value="80">80 mm</option><option value="58">58 mm</option></select></label>
        <p>In the print dialog, choose your printer and the matching roll size. Use 100% scale and turn off headers and footers if those controls are available.</p>
      </div>
      <ThermalSlip {...props} width={width}/>
    </div>
    <div className="modal-footer"><button className="button primary" onClick={()=>printThermalReport(width)}><Printer size={17}/>Print {width} mm</button></div>
  </>;
}

function ThermalSlip({report,agency,route,warning,width}:ThermalProps&{width:RollWidth}){
  const rows:[string,number|null][]=[
    [report.dailySales&&!report.salesTotalTooLow?'Total sales':'Recorded invoice value',report.invoiceValue],['New credit',report.newCredit],
    ['Cash from sales',report.cashFromInvoices],['Cheques from sales',report.salesCheques],['Old balance cash',report.cashFromCollections],
    ['Expected cash',report.expectedCash],['Counted cash',report.physicalCash],['Cash difference',report.difference],
    ['Cheques received',report.chequesReceived],['Cheques deposited',report.chequesDeposited],
    ['Cheques cleared',report.chequesCleared],['Cheques returned',report.chequesReturned],
    ['Est. gross profit (7%)',estimateGrossProfit(report.invoiceValue)]
  ];
  return <article className={`thermal-slip thermal-${width}`}>
        <header>
          <strong>HG Saman Indika Wimalaratna</strong>
          <div style={{fontSize:'0.82rem',fontWeight:'bold'}}>Authorized Distributor for Lakmee Export Lanka PVT LTD</div>
          <div style={{fontSize:'0.78rem'}}>No 207/1, Palugasdamana, Polonnaruwa</div>
          <div style={{fontSize:'0.82rem',fontWeight:'bold'}}>Contact : 0765496411</div>
          <div style={{margin:'6px 0 2px',borderTop:'1px dashed #000',paddingTop:'4px'}}><strong>{agency}</strong></div>
          <div style={{fontSize:'0.8rem'}}>Daily collections report · {report.date}</div>
        </header>
        <p>{route ? `${route} · Recorded invoices only` : 'All routes'}</p>
        {report.salesTotalTooLow&&<p>Daily sales total needs review. Figures use recorded invoices.</p>}
        {warning&&<p>{warning}</p>}
        <dl>{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value===null?'—':money(value)}</dd></div>)}</dl>
        {report.originalClose&&<p>Original expected cash {money(report.originalClose.snapshot.expectedCash)}{report.revised?' · revised figures above':''}</p>}
        <footer>
          <div style={{marginBottom:'4px'}}>{report.invoiceCount} invoices · {report.collectionCount} collections</div>
          <div style={{borderTop:'1px dashed #000',paddingTop:'4px',fontWeight:'bold'}}>System Developed By : Dewmika Anusara</div>
          <div>www.dew.pshycolab.com | 0763107113</div>
        </footer>
  </article>;
}
