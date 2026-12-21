/* Microsoft Clarity（12-21 前田さん）。本番の www.goodnorm.com だけで動く。
   運営の端末は ?gn_internal=1 を一度開くと何も送らない（0 で戻す・GA4 と共通）。
   gnLog(名前, 中身): 0 件だった検索・読めなかった写真を残す。Clarity の「スマート イベント」と「カスタム タグ」で見る */
(function(){
var L=null,q=new URLSearchParams(location.search);
try{L=localStorage;if(q.get('gn_internal')==='1')L.setItem('gn_internal','1');if(q.get('gn_internal')==='0')L.removeItem('gn_internal');
 if(L.getItem('gn_internal')==='1')return;
 if(q.get('gn_clarity')==='test')L.setItem('gn_clarity','test')}catch(e){}  // リハーサルの URL で確かめる時だけ ?gn_clarity=test
var test=false;try{test=!!L&&L.getItem('gn_clarity')==='test'}catch(e){}
if(location.hostname!=='www.goodnorm.com'&&!test)return;
var w=window;w.clarity=w.clarity||function(){(w.clarity.q=w.clarity.q||[]).push(arguments)};
var s=document.createElement('script');s.async=true;s.src='https://www.clarity.ms/tag/zwjv2eowhx';document.head.appendChild(s);
var seen={},n=0;
w.gnLog=function(name,val){val=String(val).slice(0,200);var k=name+val;if(seen[k]||n>=30)return;seen[k]=1;n++;w.clarity('event',name);w.clarity('set',name,val)};
if(test)w.clarity('set','test','1');
var bad=function(t){var u=t.currentSrc||t.src||'';if(/^https?:/.test(u))w.gnLog('photo_ng',location.pathname+(t.dataset.pid?'#'+t.dataset.pid:'')+' '+u.replace(/^https?:\/\//,'').split('?')[0])};
document.addEventListener('error',function(e){if(e.target&&e.target.tagName==='IMG')bad(e.target)},true);
})();
