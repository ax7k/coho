"""Short-lived reuse of line-pair indices, isolated by release and browser tab.

Document text, generated prompts, prices and arithmetic never enter this cache.
Only use if the server has given the matcher an explicit scoped generator.
"""
from collections import OrderedDict
from hashlib import sha256
import hmac
import json
import re
import secrets
import time
import threading

class PairCache:
    def __init__(self, ttl=600, max_entries=80, clock=time.monotonic):
        self.ttl,self.capacity,self.clock = ttl,max_entries,clock
        self._key=secrets.token_bytes(32)
        self._entries=OrderedDict()
        self._lock=threading.Lock()

    def fingerprint(self, version, session, rows):
        if not session or not re.fullmatch(r"[a-zA-Z0-9-]{24,64}",session):
            return None
        message=json.dumps([version,session,rows],ensure_ascii=True,separators=(",",":")).encode()
        return hmac.new(self._key,message,sha256).digest()

    def trim(self):
        with self._lock:
            now=self.clock()
            for key in list(self._entries):
                if self._entries[key][0]<=now:
                    del self._entries[key]

    def get(self,digest):
        if not digest:
            return None
        self.trim()
        with self._lock:
            entry=self._entries.get(digest)
            if entry:
                self._entries.move_to_end(digest)
                return entry[1]

    def put(self,digest,indices,state):
        if digest is None or state not in ("suggested","no_matches"):
            return
        with self._lock:
            self._entries[digest]=(self.clock()+self.ttl,(tuple(indices),state))
            while len(self._entries)>self.capacity:
                self._entries.popitem(last=False)


class ReviewModel:
    def __init__(self,cache,session,version,generate):
        self.cache,self.session,self.version,self.generate=cache,session,version,generate
        self.reused=False
        self.calls=0
        self.digest=None

    def __call__(self,*args,**kw):
        self.calls+=1
        return self.generate(*args,**kw)

    def lookup_pairs(self,po,inv,duplicates):
        def signature(items):
            return [[r.line,r.sku,r.name] for r in items]
        self.digest=self.cache.fingerprint(self.version,self.session,
                                            [signature(po),signature(inv),sorted(duplicates)])
        found=self.cache.get(self.digest)
        if found is None:
            return None
        indices,state=found
        left={p.line:p for p in po}
        right={i.line:i for i in inv}
        self.reused=True
        return [(left[a],right[b]) for a,b in indices],state

    def remember_pairs(self,links,state):
        self.cache.put(self.digest,[(po.line,inv.line) for po,inv in links],state)
