"""Synthetic serial -> actual fitted model -> local WebSocket integration check.
Not a headset measurement or an evaluation of mental-state accuracy.
"""
import asyncio,json,math,os,pty,subprocess,sys,threading,time
from pathlib import Path
from websockets.asyncio.client import connect
ROOT=Path(__file__).resolve().parents[1]
def frame(payload):return b'\xaa\xaa'+bytes([len(payload)])+payload+bytes([(~sum(payload))&255])
async def main():
 master,slave=pty.openpty();port=os.ttyname(slave)
 stop=threading.Event();bad=threading.Event()
 def writer():
  count=0;deadline=time.monotonic()
  while not stop.is_set():
   data=frame(bytes([2,200 if bad.is_set() else 0]))
   for j in range(51):
    value=round(100*math.sin(2*math.pi*10*count/512));count+=1
    data+=frame(b'\x80\x02'+value.to_bytes(2,'big',signed=True))
   os.write(master,data);deadline+=.1;stop.wait(max(0,deadline-time.monotonic()))
 proc=subprocess.Popen([sys.executable,str(ROOT/'tools/brainlink_live.py'),'--port',port,'--ws-port','18765'],stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
 thread=threading.Thread(target=writer,daemon=True);thread.start()
 try:
  ws=None
  for i in range(80):
   if proc.poll() is not None:raise RuntimeError(proc.stderr.read().decode())
   try:
    ws=await connect('ws://127.0.0.1:18765',origin='http://localhost:8080');break
   except OSError:await asyncio.sleep(.1)
  if ws is None:raise AssertionError('WebSocket receiver did not start')
  async with ws:
   async def receive_until(predicate):
    while True:
     p=json.loads(await ws.recv())
     if predicate(p):return p
   result=await asyncio.wait_for(receive_until(lambda p:p.get('type')=='eeg' and p.get('quality')==1),12)
   assert result['source']=='brainlink_live' and result['mapping_confirmed']
   assert result['label'] in ['Focus','Relax','Stroop','Unknown']
   bad.set()
   invalid=await asyncio.wait_for(receive_until(lambda p:p.get('type')=='status' and p.get('eeg') is False),2)
   assert invalid['source']=='brainlink_live'
   print(json.dumps({'synthetic_serial_actual_model_websocket':'passed','source':result['source'],'label':result['label'],'bad_contact_stops_eeg':True,'hardware_validation':False}))
 finally:
  stop.set();thread.join(timeout=2);proc.terminate()
  try:proc.wait(timeout=3)
  except subprocess.TimeoutExpired:proc.kill();proc.wait()
  os.close(master);os.close(slave)
if __name__=='__main__':asyncio.run(main())
