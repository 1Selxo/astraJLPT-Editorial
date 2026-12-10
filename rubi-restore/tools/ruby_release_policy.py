"""Final release acceptance; canonical annotation checks remain in current_ruby."""
import hashlib,json
TYPOGRAPHY='rubi-typography-20261109-v1'
def is_current(release):
 from release_contract import contract
 return release==TYPOGRAPHY or release in contract().get('additional_releases',{})
def is_expanded(release):return is_current(release)
def validate_derivative_overlay(overlay):
 from release_contract import owner
 row=owner(overlay['unit_id'])
 encoded=json.dumps(overlay['annotations'],ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
 if overlay['release_id']!=row['release_id'] or not is_current(row['release_id']) or hashlib.sha256(encoded).hexdigest()!=row['annotations_sha256']:
  raise ValueError('Accepted final annotations changed; explicit revalidation required')
 if len(overlay['annotations'])!=row['annotation_count']:raise ValueError('Changed annotation count')
 return set(row['allowed_annotation_releases'])
