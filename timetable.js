(function(){
  const periods=[["08:40","09:20"],["09:30","10:10"],["10:30","11:10"],["11:20","12:00"],["13:30","14:10"],["14:20","15:00"],["15:15","15:55"]];
  let timetable=null,loadError=false;
  const minute=s=>{const a=s.split(":").map(Number);return a[0]*60+a[1]};
  function current(){
    const d=new Date(),day=d.getDay(),m=d.getHours()*60+d.getMinutes();
    if(day===0||day===6)return {day:-1,period:0,status:"今天無課表"};
    const i=periods.findIndex(p=>m>=minute(p[0])&&m<minute(p[1]));
    if(i>=0)return {day:day-1,period:i+1,status:"第"+(i+1)+"節"};
    let status=m<480?"上課前":m<495?"升旗／朝會／健康操":m<515?"導師時間":m<520?"準備上課":m<570?"下課中":m<590?"課間活動":m<670?"下課中":m<680?"課間活動":m<720?"下課中":m<800?"午餐／午休":m<810?"準備上課":m<850?"下課中":m<860?"課間活動":m<900?"下課中":m<915?"課間活動":m<955?"下課中":"放學後";
    return {day:day-1,period:0,status};
  }
  function paint(){
    const app=document.getElementById("app");
    if(!app||!app.querySelector(".floorTabs"))return;
    const now=current(),dateLabel=new Intl.DateTimeFormat("zh-TW",{year:"numeric",month:"long",day:"numeric",weekday:"short"}).format(new Date());
    const heroLines=app.querySelectorAll(".hero .small");
    const header=heroLines[heroLines.length-1];
    if(header){const value=dateLabel+" · "+(now.period?"目前第"+now.period+"節":now.status);if(header.textContent!==value)header.textContent=value}
    app.querySelectorAll(".room").forEach(card=>{
      const id=card.querySelector(".roomName")?.textContent.trim();
      if(!id)return;
      let label=loadError?"課表載入失敗":!timetable?"課表載入中…":!now.period?now.status:"第"+now.period+"節 · "+((timetable[id]||[])[(now.period-1)*5+now.day]||"本節未排課");
      let badge=card.querySelector(".scheduleBadge");
      if(!badge){badge=document.createElement("div");badge.className="scheduleBadge";const time=card.querySelector(".time");if(time)card.insertBefore(badge,time);else card.appendChild(badge)}
      const value="📘 "+label;if(badge.textContent!==value)badge.textContent=value;
    });
  }
  const style=document.createElement("style");
  style.textContent=".scheduleBadge{font-size:10px;line-height:1.35;color:#115e59;background:#f0fdfa;border:1px solid #ccfbf1;border-radius:8px;padding:4px 5px;margin-top:6px;min-height:24px}";
  document.head.appendChild(style);
  document.addEventListener("click",()=>setTimeout(paint,0),true);
  fetch("./timetable.json?v=115").then(r=>{if(!r.ok)throw new Error("課表讀取失敗");return r.json()}).then(data=>{if(Object.keys(data).length!==45)throw new Error("課表班級數不符");timetable=data;paint()}).catch(()=>{loadError=true;paint()});
  setInterval(paint,60000);
})();
