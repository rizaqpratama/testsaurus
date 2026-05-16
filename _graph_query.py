import json
from collections import deque

with open('graphify-out/graph.json') as f:
    g = json.load(f)

auth_keywords = ['auth', 'jwt', 'guard', 'permission', 'oauth', 'token', 'session', 'login', 'password']
target_nodes = set()
queue = deque()

for node in g['nodes']:
    nid = node['id']
    if any(k in nid.lower() for k in auth_keywords):
        target_nodes.add(nid)
        queue.append(nid)

edges_by_src = {}
for e in g['links']:
    edges_by_src.setdefault(e['source'], []).append((e['target'], e.get('label','')))

while queue:
    curr = queue.popleft()
    for nxt, lbl in edges_by_src.get(curr, []):
        if nxt not in target_nodes:
            target_nodes.add(nxt)
            queue.append(nxt)

sub_nodes = [n for n in g['nodes'] if n['id'] in target_nodes]
print(f'Auth subgraph: {len(sub_nodes)} nodes')
for n in sorted(sub_nodes, key=lambda x: x['id'])[:20]:
    print(f'  {n["id"]}')