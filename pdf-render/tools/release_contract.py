"""Checked snapshot of the accepted written release; not a new approval grant.

Reference-only witnesses are explicitly identified and never opened as local
files. All packaged inputs and the exact current annotations remain hash-bound.
"""
import copy,hashlib,json
from functools import lru_cache
from pathlib import Path
from package_paths import ROOT,BASE,resource,digest_file
PATH=BASE/'contracts/accepted-release.json'

@lru_cache(maxsize=1)
def registered_workbooks():
 from modern_public_output import PUBLICATIONS
 from public_paths import RENAMED
 entries=json.loads(PUBLICATIONS.read_bytes())['entries']
 books=[p for p in entries if p['content_kind']=='workbook']
 by_unit={p['content_unit']:p for p in books}
 if len(books)!=len(by_unit) or set(by_unit)!=set(RENAMED):
  raise ValueError('Changed workbook publication roster')
 return by_unit

def validate_workbooks(owners):
 from modern_public_output import workbook_identity
 from public_paths import renderer_pdf
 books=registered_workbooks()
 if {u for u,row in owners.items() if row['public_output']['class']=='workbook'}!=set(books):
  raise ValueError('Accepted workbook owners differ from the registry')
 for unit,book in books.items():
  row=owners[unit];public=row['public_output']
  expected=workbook_identity(unit,book)
  expected.update(unit=unit,complete_path=renderer_pdf(unit,None),
                  body_path=f'diagnostics/bodies/{unit}.workbook.body-only.pdf',
                  internal_render_edition=row['selection']['render_edition'])
  if (any(public.get(key)!=value for key,value in expected.items())
      or row['selection']['public_filename']!=Path(expected['complete_path']).name
      or row['question_count']!=book['scored_questions']):
   raise ValueError('Changed accepted workbook identity: '+unit)

def read_snapshot():
 """Read the sealed roster for metadata consumers without loading rendering resources."""
 value=json.loads(PATH.read_text('utf-8'))
 expected=(PATH.with_suffix('.sha256')).read_text('ascii').strip()
 if digest_file(PATH)!=expected:raise ValueError('Changed accepted release contract')
 previous={u for u,row in value['owners'].items() if row['release_id']==value['release_id']}
 additions=value.get('additional_releases',{})
 admitted=[u for release,units in additions.items() for u in units
           if value['owners'].get(u,{}).get('release_id')==release]
 if (len(previous)!=201 or len(admitted)!=sum(map(len,additions.values()))
     or len(set(admitted))!=len(admitted) or previous|set(admitted)!=set(value['owners'])):
  raise ValueError('Changed owner roster or release membership')
 validate_workbooks(value['owners'])
 return value

@lru_cache(maxsize=1)
def contract():
 value=read_snapshot()
 for name,digest in value.get('runtime_inputs',{}).items():
  target=ROOT/name
  if not target.is_file() or digest_file(target)!=digest:raise ValueError('Changed accepted renderer input: '+name)
 return value
def owner(unit):
 from unit_identity import canonical_unit
 unit=canonical_unit(unit)
 try:return contract()['owners'][unit]
 except KeyError:raise ValueError('Unit outside the accepted written release: '+unit)
def check_binding(binding):
 path=resource(binding['path'])
 if not path.is_file() or digest_file(path)!=binding['sha256']:raise ValueError('Changed accepted input: '+binding['path'])
 return path
def verify_source(source_id,expected):
 record=contract()['sources'].get(source_id)
 if record is None or record['sha256']!=expected:raise ValueError('Unregistered source evidence: '+source_id)
 if record.get('packaged_path'):
  check_binding({'path':record['packaged_path'],'sha256':expected})
 elif record['role']!='frozen_evidence_reference':raise ValueError('Unavailable rendering dependency')
 return record
def identity(unit,witness=None,edition=None):
 row=owner(unit);admission=row['admission']
 if witness and admission.get('source_path'):
  if any(witness.get(k)!=admission[k] for k in ('source_path','source_sha256')):raise ValueError('Unbound public source identity')
 result=copy.deepcopy(row['public_output'])
 if edition is not None:result['internal_render_edition']=edition
 return result
def checked_owner(unit):
 row=owner(unit)
 check_binding(row['selection']['editorial']);check_binding(row['selection']['sidecar'])
 check_binding(row['selection']['defaults'])
 return row
