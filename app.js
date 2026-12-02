(() => {
  const cfg = window.APP_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  let supabase = null;
  let pumpState = "OFF";
  let pumpMode = "AUTO";
  let demo = true;
  let chartData = [];
  let toastTimer;

  const demoRows = [
    {time:"13.05", soil_moisture:42, prediction:1, pump_status:"OFF"},
    {time:"13.00", soil_moisture:44, prediction:0, pump_status:"OFF"},
    {time:"12.55", soil_moisture:46, prediction:0, pump_status:"OFF"}
  ];

  function showToast(message) {
    $("toast").textContent = message;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3200);
  }
  function setConnection(ok, text) {
    $("connection").classList.toggle("disconnected", !ok);
    $("connectionText").textContent = text;
  }
  function formatNumber(value, digits=1) {
    if (value === null || value === undefined || value === "") return "—";
    return Number(value).toLocaleString("id-ID", {maximumFractionDigits:digits});
  }
  function updateSensors(row) {
    $("soilMoisture").textContent = formatNumber(row.soil_moisture, 0);
    $("soilTemp").textContent = formatNumber(row.soil_temperature, 1);
    $("airTemp").textContent = formatNumber(row.air_temperature, 1);
    $("airHumidity").textContent = formatNumber(row.air_humidity, 0);
    $("light").textContent = formatNumber(row.light_intensity, 0);
  }
  function updatePrediction(row) {
    const klass = Number(row.prediction_class ?? row.prediction ?? 0);
    const needsWater = klass === 1;
    $("predictionPill").textContent = needsWater ? "Perlu penyiraman — kelas 1" : "Tidak perlu menyiram — kelas 0";
    $("predictionPill").classList.toggle("neutral", !needsWater);
    $("probability").textContent = row.probability == null ? "—" : formatNumber(row.probability, 2);
    $("predictionTime").textContent = row.created_at ? new Date(row.created_at).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Makassar"})+" WITA" : "—";
  }
  function updatePump(state, mode) {
    pumpState = String(state || "OFF").toUpperCase() === "ON" ? "ON" : "OFF";
    pumpMode = String(mode || pumpMode || "AUTO").toUpperCase();
    $("pumpStatus").textContent = pumpState === "ON" ? "Menyala" : "Mati";
    $("pumpStatus").className = "status-pill " + (pumpState === "ON" ? "on" : "off");
    $("pumpMode").textContent = pumpMode === "MANUAL" ? "Mode manual" : "Mode otomatis";
    $("decisionSource").textContent = pumpMode === "MANUAL" ? "Perintah manual" : "Model LSTM";
    $("pumpOn").classList.toggle("active", pumpState === "ON");
    $("pumpOff").classList.toggle("active", pumpState === "OFF");
    $("modeToggle").textContent = pumpMode === "MANUAL" ? "Beralih ke otomatis" : "Beralih ke manual";
  }
  function renderHistory(rows) {
    const body = $("historyBody");
    body.innerHTML = "";
    (rows || []).slice(0, Number(cfg.HISTORY_LIMIT || 8)).forEach(row => {
      const tr = document.createElement("tr");
      const time = row.created_at ? new Date(row.created_at).toLocaleTimeString("id-ID",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Makassar"}) : (row.time || "—");
      const moisture = row.soil_moisture == null ? "—" : formatNumber(row.soil_moisture,0)+"%";
      const klass = Number(row.prediction_class ?? row.prediction ?? 0);
      const pump = String(row.pump_status || "OFF").toUpperCase();
      [time, moisture, klass+" — "+(klass===1?"perlu menyiram":"tidak perlu"), pump==="ON"?"Menyala":"Mati"].forEach(v => {
        const td=document.createElement("td"); td.textContent=v; tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }
  function drawChart() {
    const canvas=$("trendChart"), rect=canvas.getBoundingClientRect(), dpr=window.devicePixelRatio||1;
    if(!rect.width) return;
    canvas.width=rect.width*dpr; canvas.height=rect.height*dpr;
    const ctx=canvas.getContext("2d"); ctx.scale(dpr,dpr);
    const w=rect.width,h=rect.height, left=30,right=12,top=12,bottom=16;
    const cw=w-left-right,ch=h-top-bottom;
    ctx.clearRect(0,0,w,h);
    ctx.strokeStyle="#dce5f0";ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left,top+ch);ctx.lineTo(w-right,top+ch);ctx.stroke();
    ctx.fillStyle="#9aa8ba";ctx.font="9px sans-serif";ctx.fillText("100",5,top+4);ctx.fillText("0",15,top+ch+3);
    const soil=chartData.length?chartData.map(x=>Number(x.soil_moisture||0)):[64,66,68,63,54,44,39,42,53,62,67,65,59,54,58];
    const temp=chartData.length?chartData.map(x=>Number(x.air_temperature||0)):[20,21,24,30,36,41,44,42,36,29,24,21,20,19,18];
    const norm=(arr,min,max)=>arr.map(v=>Math.max(0,Math.min(100,(v-min)/(max-min)*100)));
    function line(values,color,min,max){
      const vals=norm(values,min,max);ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=1.7;
      vals.forEach((v,i)=>{const x=left+(i/(Math.max(vals.length-1,1)))*cw;const y=top+ch-(v/100)*ch;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});
      ctx.stroke();
    }
    line(soil,"#4d70ff",0,100);line(temp,"#d99a4b",15,45);
  }
  async function fetchLatest() {
    const {data,error}=await supabase.from(cfg.SENSOR_TABLE||"sensor_readings").select("*").order("created_at",{ascending:false}).limit(1);
    if(error) throw error;
    if(data?.[0]) updateSensors(data[0]);
  }
  async function fetchPrediction() {
    const {data,error}=await supabase.from(cfg.PREDICTION_TABLE||"irrigation_predictions").select("*").order("created_at",{ascending:false}).limit(1);
    if(error) throw error;
    if(data?.[0]) updatePrediction(data[0]);
  }
  async function fetchPump() {
    const {data,error}=await supabase.from(cfg.PUMP_TABLE||"pump_status").select("*").order("updated_at",{ascending:false}).limit(1);
    if(error) throw error;
    if(data?.[0]) updatePump(data[0].state || data[0].pump_status, data[0].mode);
  }
  async function fetchHistory() {
    const {data,error}=await supabase.from(cfg.PREDICTION_TABLE||"irrigation_predictions").select("*").order("created_at",{ascending:false}).limit(Number(cfg.HISTORY_LIMIT||8));
    if(error) throw error;
    renderHistory(data||[]);
  }
  async function sendPumpCommand(state) {
    if(pumpMode!=="MANUAL"){showToast("Ubah ke mode manual terlebih dahulu.");return;}
    if(!cfg.API_BASE_URL){showToast("Backend belum dikonfigurasi. Isi API_BASE_URL di config.js.");return;}
    try {
      $("pumpOn").disabled=$("pumpOff").disabled=true;
      const response=await fetch(cfg.API_BASE_URL+(cfg.PUMP_ENDPOINT||"/api/pump"),{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({state,mode:"MANUAL",source:"web_dashboard"})
      });
      if(!response.ok) throw new Error("Backend merespons HTTP "+response.status);
      const result=await response.json().catch(()=>({}));
      if(result.state || result.pump_status) updatePump(result.state||result.pump_status,"MANUAL");
      showToast("Perintah "+state+" berhasil dikirim ke backend.");
    } catch(err) { showToast("Gagal mengirim perintah: "+err.message); }
    finally {$("pumpOn").disabled=$("pumpOff").disabled=false;}
  }
  async function setMode(mode) {
    if(!cfg.API_BASE_URL){showToast("Backend belum dikonfigurasi. Mode belum dapat diubah.");return;}
    try{
      const response=await fetch(cfg.API_BASE_URL+(cfg.PUMP_ENDPOINT||"/api/pump"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode,state:pumpState,source:"web_dashboard"})});
      if(!response.ok) throw new Error("HTTP "+response.status);
      updatePump(pumpState,mode);showToast("Mode pompa diubah ke "+mode+".");
    }catch(err){showToast("Gagal mengubah mode: "+err.message);}
  }
  function startRealtime() {
    const tables=[cfg.SENSOR_TABLE||"sensor_readings",cfg.PREDICTION_TABLE||"irrigation_predictions",cfg.PUMP_TABLE||"pump_status"];
    const channel=supabase.channel("smart-irrigation-live");
    tables.forEach(table=>channel.on("postgres_changes",{event:"*",schema:"public",table},payload=>{
      const row=payload.new||{};
      if(table===(cfg.SENSOR_TABLE||"sensor_readings")){updateSensors(row);chartData.push(row);chartData=chartData.slice(-40);drawChart();}
      if(table===(cfg.PREDICTION_TABLE||"irrigation_predictions")){updatePrediction(row);fetchHistory().catch(console.error);}
      if(table===(cfg.PUMP_TABLE||"pump_status"))updatePump(row.state||row.pump_status,row.mode);
    }));
    channel.subscribe(status=>{if(status==="SUBSCRIBED")setConnection(true,"Terhubung · data langsung dari basis data");});
  }
  function startDemo() {
    renderHistory(demoRows);
    updatePump("OFF","AUTO");
    chartData=[];
    drawChart();
    $("controlNote").textContent="Mode demo: isi API_BASE_URL dan aktifkan backend untuk mengendalikan pompa fisik.";
  }
  $("pumpOn").addEventListener("click",()=>sendPumpCommand("ON"));
  $("pumpOff").addEventListener("click",()=>sendPumpCommand("OFF"));
  $("modeToggle").addEventListener("click",()=>setMode(pumpMode==="MANUAL"?"AUTO":"MANUAL"));
  window.addEventListener("resize",drawChart);

  if(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase){
    try{
      supabase=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
      demo=false;
      $("deviceStatus").textContent="Menunggu data";
      $("controlNote").textContent="Pilih mode manual untuk mengaktifkan tombol ON/OFF.";
      Promise.all([fetchLatest(),fetchPrediction(),fetchPump(),fetchHistory()])
        .then(()=>{setConnection(true,"Terhubung · data dari Supabase");$("deviceStatus").textContent="Terhubung";})
        .catch(err=>{setConnection(false,"Koneksi database bermasalah");showToast("Gagal mengambil data: "+err.message);});
      startRealtime();
    }catch(err){setConnection(false,"Konfigurasi Supabase tidak valid");startDemo();}
  } else {
    startDemo();
    setConnection(false,"Mode demo — konfigurasi Supabase diperlukan");
    $("deviceStatus").textContent="Demo";
  }
  setTimeout(drawChart,80);
})();