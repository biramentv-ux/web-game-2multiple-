'use strict';
const crypto=require('node:crypto');
const DISCONNECT_GRACE_MS=45000;
const CLIENT_INPUT_MIN_MS=25;
const MAX_INPUT_SEQUENCE=2147483647;
const RESUME_TOKEN_PATTERN=/^[A-Za-z0-9_-]{43}$/;
function newResumeToken(){return crypto.randomBytes(32).toString('base64url');}
function validResumeToken(a,b){
  if(typeof a!=='string'||typeof b!=='string'||!RESUME_TOKEN_PATTERN.test(a)||!RESUME_TOKEN_PATTERN.test(b)||a.length!==43||b.length!==43)return false;
  return crypto.timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
/* Input sequence numbers are strictly increasing per connected socket. */
function acceptInputSeq(ws,data,now){
  if(!Number.isSafeInteger(data.seq)||data.seq<0||data.seq>MAX_INPUT_SEQUENCE)return false;
  if(data.seq<=ws.lastInputSeq)return false;
  if(now-ws.lastInputAt<CLIENT_INPUT_MIN_MS)return false;
  ws.lastInputSeq=data.seq;
  ws.lastInputAt=now;
  return true;
}
function networkSnapshot(ws){
  return {id:ws.id,connected:ws.readyState===1,received:ws.receivedInputs||0};
}
module.exports={DISCONNECT_GRACE_MS,CLIENT_INPUT_MIN_MS,newResumeToken,validResumeToken,acceptInputSeq,networkSnapshot};
