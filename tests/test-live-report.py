import importlib.util
from pathlib import Path
p=Path(__file__).resolve().parents[1]/'tools'/'analyser_sommeil_live.py'
spec=importlib.util.spec_from_file_location('sreport',p)
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
data=[
{'receivedAt':'2026-10-25T23:00:00Z','origin':'2/78 · réponse','asleep':False,'worn':True},
{'receivedAt':'2026-10-25T23:20:00Z','origin':'2/79 · notification','asleep':True,'worn':True},
{'receivedAt':'2026-10-25T23:35:00Z','origin':'2/79 · notification','asleep':False,'worn':True},
]
r=m.check(data)
assert r['push']==2 and r['push_transitions']==1 and r['asleep']==1
assert m.check([])['known']==0
try: m.check([{'receivedAt':'invalid','origin':'2/79','asleep':True}]);raise AssertionError
except ValueError: pass
print('Tests analyse de journal réussis')
