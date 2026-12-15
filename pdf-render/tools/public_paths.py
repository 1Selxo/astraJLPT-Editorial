"""Canonical reader IDs and approved publication PDF filenames."""
from h28_identity import PRACTICE
from unit_identity import canonical_unit, legacy_unit

# These ten publications share a filename convention, but only eight are
# standalone workbook editions. The two sets keep their own publication dates.
DIRECT = {f'N{n}_workbook_{year}': year
          for year, levels in [(2012, (2, 4, 5)), (2018, (1, 2, 3, 4, 5))]
          for n in levels}
CONTAINED = {'N1_set_2011_2012': (2012, 69), 'N3_set_2011_2012': (2012, 72)}
RENAMED = {unit: f'{unit[:2]}_{year}.workbook' for unit, year in DIRECT.items()}
RENAMED.update({unit: unit + '.workbook' for unit in CONTAINED})

def stem(unit):
    unit = canonical_unit(unit)
    return RENAMED.get(unit, unit)

def html_path(unit):
    return 'papers/'+canonical_unit(unit)+'.html'

def site_pdf(unit, variant='regular'):
    unit = canonical_unit(unit)
    assert variant in ('regular','norubi')
    suffix = '.norubi' if variant=='norubi' and unit in RENAMED else ''
    return ('assets/pdfs' if variant=='regular' else 'assets/pdfs-norubi')+'/'+stem(unit)+suffix+'.pdf'

def renderer_pdf(unit, previous, variant='regular'):
    unit = canonical_unit(unit)
    if variant not in ('regular', 'norubi'):
        raise ValueError('Invalid PDF variant: ' + variant)
    if unit not in RENAMED:return previous
    return ('output/' if variant=='regular' else 'outputnorubi/')+stem(unit)+('.pdf' if variant=='regular' else '.norubi.pdf')

def approved_transition(unit, before, after):
    unit = canonical_unit(unit)
    return before==after or (unit in RENAMED and after==renderer_pdf(unit,before))

def publication(unit):
    unit = canonical_unit(unit)
    if unit in CONTAINED:
        spec = PRACTICE[unit]
        return {'id':unit, 'kind':'practice_set', 'year':spec['year'],
                'title':spec['title'], 'sitting':None, 'level':unit[:2]}
    if unit not in DIRECT:return None
    year=DIRECT[unit]
    return {'id':f'JLPT_WORKBOOK_{year}_{unit[:2]}','kind':'workbook','year':year,
            'title':'Official Practice Workbook'+(' Vol. 2' if year==2018 else ''),
            'sitting':None,'level':unit[:2],
            'registry_approval_status':'approved_workbook_typography_20261109',
            'legacy_requested_sitting':{'year':int(legacy_unit(unit)[-4:]),'month':int(legacy_unit(unit)[3:5]),'coverage':'unrecovered'}}
