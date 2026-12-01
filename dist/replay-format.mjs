export const EEG_LABELS=['Focus','Relax','Stroop','Unknown','Task1','Task2','Task3'];
export const TASK_LABELS=['Focus','Relax','Stroop','Task1','Task2','Task3'];
export function validateReplay(d){
 if(!Array.isArray(d?.records)||!d.records.length||d.records.length>1000)throw Error('回放需含 1～1,000 段紀錄');
 if(d.selection!==undefined&&!['scenario','sequential'].includes(d.selection))throw Error('回放順序格式不符');
 for(const r of d.records){
  if(!EEG_LABELS.includes(r.label)||!TASK_LABELS.includes(r.task)||typeof r.quality!=='boolean'||!Number.isFinite(r.seconds)||r.seconds<=0||r.seconds>60||!Array.isArray(r.trace)||!r.trace.length||r.trace.length>=20001||!r.trace.every(Number.isFinite))throw Error('回放紀錄格式不符');
  if(r.segments!==undefined){
   if(!Array.isArray(r.segments)||!r.segments.length||r.segments.length>100||d.selection!=='sequential')throw Error('分類時間序列需使用循序回放');
   let last=-1;
   for(const s of r.segments){if(!Number.isFinite(s.at)||s.at<0||s.at>r.seconds||s.at<=last||!EEG_LABELS.includes(s.label)||typeof s.quality!=='boolean')throw Error('分類時間序列格式不符');last=s.at;}
  }
 }
 return d;
}
