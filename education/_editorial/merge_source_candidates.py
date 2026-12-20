"""Transactional JSON three-way intake; base bytes are checked from immutable git b139."""
import copy,hashlib,json,subprocess,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];BASE='b139760ce2c642ce61d2110e454280a8a60375e5';MISSING=object()
def digest(b):return hashlib.sha256(b).hexdigest()
def stable(v):return json.dumps(v,ensure_ascii=False,sort_keys=True,separators=(',',':'))
def reordered(b,t):
 for key in ['path','id','slug']:
  if all(isinstance(x,dict)and key in x for x in b+t):
   a=[x[key]for x in b];c=[x[key]for x in t]
   if set(a)==set(c)and a!=c:return True
 # An existing identical object/value must not move into another index.
 return any(x!=b[i]and stable(x)in{stable(v)for v in b}for i,x in enumerate(t[:len(b)]))
def clone(v):return MISSING if v is MISSING else copy.deepcopy(v)
def merge(b,o,t,path=(),append_paths=()):
 if t==b:return clone(o)
 if o==t:return clone(o)
 if isinstance(b,dict)and isinstance(o,dict)and isinstance(t,dict):
  out={}
  for k in dict.fromkeys([*b,*o,*t]):
   v=merge(b.get(k,MISSING),o.get(k,MISSING),t.get(k,MISSING),path+(k,),append_paths)
   if v is not MISSING:out[k]=v
  return out
 if isinstance(b,list)and isinstance(o,list)and isinstance(t,list):
  if reordered(b,t):raise ValueError('Array reordered at '+str(path))
  if len(t)!=len(b):
   if path not in append_paths or t[:len(b)]!=b or len(t)<len(b):raise ValueError('Undeclared array length change '+str(path))
   if o[:len(b)]!=b:raise ValueError('Append conflicts with changed prefix '+str(path))
   extra=t[len(b):]
   if o==b:return copy.deepcopy(t)
   if o[len(b):]==extra:return clone(o)
   raise ValueError('Concurrent appends need explicit reconciliation '+str(path))
  if len(o)!=len(b):raise ValueError('Current array length differs '+str(path))
  return[merge(x,y,z,path+(i,),append_paths)for i,(x,y,z)in enumerate(zip(b,o,t))]
 if o==b:return t if t is MISSING else copy.deepcopy(t)
 raise ValueError('Conflicting leaf '+str(path))
def apply(manifest):
 repo=Path(manifest.get("base_repo",ROOT));staged={};receipt=[]
 for row in manifest['files']:
  p=row['path'];assert p.startswith('education/_editorial/')and p.endswith('.json')and'..'not in Path(p).parts
  raw=subprocess.check_output(['git','show',BASE+':'+p],cwd=repo);assert digest(raw)==row['base_sha256'],'Base hash mismatch '+p
  candidate=Path(row['candidate']);candidate_raw=candidate.read_bytes()
  if row.get('candidate_sha256'):assert digest(candidate_raw)==row['candidate_sha256'],'Candidate changed '+p
  ours=staged.get(p,json.loads((ROOT/p).read_text()));theirs=json.loads(candidate_raw);base=json.loads(raw)
  if row.get('prior_author_candidate'):
   prior=Path(row['prior_author_candidate']).read_bytes();assert digest(prior)==row['prior_author_sha256'],'Prior-author merge base changed '+p
   base=json.loads(prior)
  value=merge(base,ours,theirs,append_paths=tuple(tuple(x)for x in row.get('append_paths',[])))
  staged[p]=value;receipt.append({'path':p,'base_sha256':digest(raw),'candidate_sha256':digest(candidate_raw),'prior_author_sha256':row.get('prior_author_sha256')})
 # No destination mutation until EVERY file/merge passes. Retain exact versioned author inputs.
 for row in manifest['files']:
  raw=Path(row['candidate']).read_bytes();snapshot=ROOT/'.source-intake'/digest(raw)/row['path'];snapshot.parent.mkdir(parents=True,exist_ok=True);snapshot.write_bytes(raw)
 for p,value in staged.items():(ROOT/p).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n')
 return receipt
if __name__=='__main__':
 result=apply(json.loads(Path(sys.argv[1]).read_text()));print(json.dumps({'merged':result},indent=2))
