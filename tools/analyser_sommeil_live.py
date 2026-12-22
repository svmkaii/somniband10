#!/usr/bin/env python3
"""Analyse un journal JSON du SomniBand native sleep probe.
N'affirme jamais un réveil fiable uniquement d'après un flux en avant-plan.
"""
import argparse
import json
from datetime import datetime
from pathlib import Path


def check(events):
    if not isinstance(events, list):
        raise ValueError('Le journal doit être une liste JSON.')
    parsed=[]
    for idx, entry in enumerate(events):
        if not isinstance(entry, dict):
            raise ValueError(f'Entrée {idx}: objet JSON attendu')
        origin=entry.get('origin','')
        try:
            at=datetime.fromisoformat(entry['receivedAt'].replace('Z','+00:00'))
        except (TypeError, KeyError, ValueError) as exc:
            raise ValueError(f'Entrée {idx}: receivedAt ISO8601 manquant/invalide') from exc
        sleep=entry.get('asleep')
        if sleep not in (None, True, False):
            raise ValueError(f'Entrée {idx}: asleep doit être true/false/null')
        if sleep is not None and not isinstance(sleep,bool):
            raise ValueError(f'Entrée {idx}: asleep booléen obligatoire')
        worn=entry.get('worn')
        if worn is not None and not isinstance(worn,bool):
            raise ValueError(f'Entrée {idx}: worn doit être true/false/null')
        kind='push' if '2/79' in origin else 'poll' if '2/78' in origin else 'unknown'
        parsed.append((at,kind,sleep,worn))
    parsed.sort(key=lambda t:t[0])
    known=[x for x in parsed if x[2] is not None]
    push=[x for x in known if x[1]=='push']
    transitions=[(a,b) for a,b in zip(known,known[1:]) if a[2]!=b[2]]
    push_transitions=[(a,b) for a,b in zip(push,push[1:]) if a[2]!=b[2]]
    slept=[x for x in known if x[2] is True and x[3] is not False]
    return {'observations':len(parsed),'known':len(known),'push':len(push),
            'poll':sum(x[1]=='poll' for x in known),'transitions':len(transitions),
            'push_transitions':len(push_transitions),'asleep':len(slept),
            'first':parsed[0][0].isoformat() if parsed else None,
            'last':parsed[-1][0].isoformat() if parsed else None}


def summary(stats):
    print('SomniBand • Audit du sommeil natif (2/78 et 2/79)')
    for title,key in [('Observations reçues','observations'),('États interprétables','known'),
                      ('Réponses aux demandes 2/78','poll'),('Notifications spontanées 2/79','push'),
                      ('Transitions apparentes tous messages','transitions'),
                      ('Transitions dans les seules notifications 2/79','push_transitions'),
                      ('Mesures où sommeil détecté','asleep')]:
        print(f'- {title}: {stats[key]}')
    if stats['push_transitions']:
        print('\nINDICE FAVORABLE : des états distincts sont arrivés par notifications 2/79 pendant cette session.')
        print('Cela ne garantit ni toutes les transitions, ni la continuité en arrière-plan sur iOS.')
    elif stats['push']:
        print('\nPARTIEL : notification(s) 2/79 reçue(s), mais pas de changement sommeil/éveil observé.')
    elif stats['asleep']:
        print('\nPARTIEL : la montre a répondu « endormi » sur demande 2/78, pas de push 2/79 validé.')
    else:
        print('\nNON CONCLUANT : pas d’état « endormi » ni de transition native observable.')
    print('Aucune conclusion sur les phases REM/profond/léger ou une alarme autonome sur le bracelet.')


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('json_file',type=Path)
    args=p.parse_args()
    try:
        data=json.loads(args.json_file.read_text(encoding='utf-8'))
        summary(check(data))
    except (OSError,ValueError,json.JSONDecodeError) as e:
        p.exit(2, 'Journal invalide : '+str(e)+'\n')
if __name__=='__main__': main()
