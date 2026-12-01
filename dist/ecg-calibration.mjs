// Bench-specific calibration, not a universal physiological ECG threshold.
// Same Experiment 2 gain/wiring; 25.49 s zero-generator capture, 2026-11-24.
export const DEFAULT_ECG_CALIBRATION=Object.freeze({
 minimumSpan:135,noiseSpan95:45,margin:3,samples:2549,windows:12,
 filename:'ecg-lab-2026-11-24T07-29-40-731Z.csv',
 sha256:'2fd5b560fd2d475372aee3c474212f8ca79c769bd88b8adc4923b697b1eef849',
});

export function calibrateFromBaseline(adc){
 if(!Array.isArray(adc)||adc.length<1000||adc.length>60000||!adc.every(x=>Number.isInteger(x)&&x>=0&&x<=1023))throw Error('請載入至少 1,000 筆、最多 60,000 筆有效 ADC 的 0 mV 基準。');
 if(adc.filter(x=>x<4||x>1019).length/adc.length>=.02)throw Error('基準含過多 ADC 上下限值，請先檢查電路。');
 const spans=[];
 for(let i=0;i+200<=adc.length;i+=200){const a=adc.slice(i,i+200).sort((x,y)=>x-y);spans.push(a[190]-a[10]);}
 spans.sort((a,b)=>a-b);
 const noiseSpan95=spans[Math.min(spans.length-1,Math.floor(spans.length*.95))];
 const minimumSpan=Math.max(6,Math.ceil(noiseSpan95*3));
 if(minimumSpan>=700)throw Error('基準波動太大，請確認輸入為 0 mV 並檢查接線。');
 return {minimumSpan,noiseSpan95,margin:3,samples:adc.length,windows:spans.length};
}

export function calibrationFromCsv(text){
 const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/),header=lines.shift().split(',').map(x=>x.trim());
 const ai=header.indexOf('adc'),si=header.indexOf('source');
 if(ai<0||si<0)throw Error('請使用遊戲匯出的原始 CSV，必須有 adc 與 source 欄。');
 const adc=lines.map(line=>{const c=line.split(',');if(!['serial','ble'].includes(c[si]?.trim())||!/^\d+$/.test(c[ai]?.trim()||''))throw Error('CSV 包含無效或非 USB／BLE 資料。');return Number(c[ai]);});
 return calibrateFromBaseline(adc);
}
