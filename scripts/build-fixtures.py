"""Generate fictional, reproducible Word review fixtures."""
from html import escape
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PKG = 'http://schemas.openxmlformats.org/package/2006/relationships'
OUT = Path(__file__).resolve().parents[1] / 'public' / 'fixtures'

def part(tag, contents):
    return f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:{tag} xmlns:w="{NS}" xmlns:r="{REL}">{contents}</w:{tag}>'

def run(value, removed=False):
    tag = 'delText' if removed else 't'
    return f'<w:r><w:{tag} xml:space="preserve">{escape(value)}</w:{tag}></w:r>'

def revision(i, before, after, author):
    return (f'<w:del w:id="{i}" w:author="{author}" w:date="2026-12-16T14:00:00Z">{run(before, True)}</w:del>'
            f'<w:ins w:id="{i+1}" w:author="{author}" w:date="2026-12-16T14:00:00Z">{run(after)}</w:ins>')

def para(*content, style=None, level=None):
    props = f'<w:pStyle w:val="{style}"/>' if style else ''
    if level is not None:
        props += f'<w:numPr><w:ilvl w:val="{level}"/><w:numId w:val="1"/></w:numPr>'
    return '<w:p>' + (f'<w:pPr>{props}</w:pPr>' if props else '') + ''.join(content) + '</w:p>'

def field(instruction, display):
    return (f'<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> {instruction} </w:instrText></w:r>'
            f'<w:r><w:fldChar w:fldCharType="separate"/></w:r>{run(display)}<w:r><w:fldChar w:fldCharType="end"/></w:r>')

def styles():
    return part('styles', '''
    <w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:color w:val="211E1C"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault>
      <w:pPrDefault><w:pPr><w:spacing w:after="155" w:line="298" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
    <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
    <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="75" w:after="145"/><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="58"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="345"/></w:pPr><w:rPr><w:i/><w:color w:val="504A45"/><w:sz w:val="23"/></w:rPr></w:style>
    <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="250" w:after="90"/><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>
    ''')

def content(long):
    page = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
    bodies = [
        para(run('Asset Purchase Agreement'), style='Title'),
        para(run('Northstar Studio, Inc. and Meridian Works, LLC'), style='Subtitle'),
        para(run('This Asset Purchase Agreement is entered into by Northstar Studio, Inc. (the “Buyer”) and Meridian Works, LLC (the “Seller”). The parties agree as follows.')),
        para(run('Purchase and sale'), style='Heading1', level=0),
        para(run('At Closing, the Seller will transfer the Purchased Assets listed in Exhibit A, together with the rights expressly assigned under this Agreement.')),
        para(run('Closing mechanics'), style='Heading1', level=0),
        para(run('The Seller will give the Buyer at least '), revision(31, '30 days', '10 days', 'Jordan Lee'), run('’ written notice before the proposed Closing Date. The notice must include an updated schedule of the Purchased Assets.')),
        para(run('The Buyer will deliver the purchase price in immediately available funds. The Seller will deliver the executed assignment and bill of sale.')),
        para(run('Post-Closing cooperation'), style='Heading1', level=0),
        para(run('For '), revision(33, '90 days', '60 days', 'Mina Ellis'), run(' after Closing, each party will provide reasonable access to the records reasonably required to complete the transfer.')),
        page,
        para(run('Exhibit A'), style='Heading1'),
        para(run('Purchased Assets and delivery schedule'), style='Subtitle'),
        para('<w:bookmarkStart w:id="7" w:name="DeliverySchedule"/>', run('Delivery schedule'), '<w:bookmarkEnd w:id="7"/>', style='Heading1', level=0),
        para(run('The delivery schedule includes '), '<w:commentRangeStart w:id="0"/>', run('all transferable licenses'), '<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>', run(' identified by the Seller before Closing.')),
        para(run('The Seller will provide a list of exceptions '), revision(35, 'after Closing', 'before Closing', 'Jordan Lee'), run(' and identify any consent that remains outstanding.')),
        para(run('See '), field('REF DeliverySchedule', 'Delivery schedule'), run(' for the records and assets delivered by the Seller.'), level=1),
        para(run('The schedule excludes records retained by the Seller.'), '<w:r><w:footnoteReference w:id="1"/></w:r>', level=1),
        '<w:tbl><w:tblPr><w:tblW w:w="7200" w:type="dxa"/><w:tblBorders><w:bottom w:val="single" w:sz="4" w:color="AAAAAA"/><w:insideH w:val="single" w:sz="4" w:color="AAAAAA"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="3700"/><w:gridCol w:w="3500"/></w:tblGrid>'
        + ''.join('<w:tr>' + ''.join('<w:tc><w:tcPr><w:tcW w:w="3500" w:type="dxa"/></w:tcPr>' + para(run(cell)) + '</w:tc>' for cell in row) + '</w:tr>' for row in [('Asset', 'Delivery'), ('Design archive', 'At Closing'), ('Customer records', 'As permitted')]) + '</w:tbl>',
    ]
    if long:
        for i, name in enumerate(['Definitions', 'Consent schedule', 'Financial records', 'Excluded assets', 'Closing deliverables', 'Records transfer'], 2):
            bodies += [page, para(run(name), style='Heading1')]
            for subsection in ('Scope', 'Responsibilities', 'Records', 'Timing', 'Exceptions'):
                bodies += [para(run(subsection), level=1), para(run(f'The parties will confirm the applicable {subsection.lower()} in writing. The Seller will provide the supporting records for schedule {i} to the Buyer before Closing. The parties will identify any unresolved item in the delivery schedule.'))]
    bodies += [para(run('Signatures'), style='Heading1'), para(run('Northstar Studio, Inc.  __________________________')),
               para(run('Meridian Works, LLC   __________________________'))]
    bodies += ['<w:sectPr><w:footerReference w:type="default" r:id="rId6"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1320" w:right="1370" w:bottom="1260" w:left="1370" w:header="600" w:footer="650" w:gutter="0"/></w:sectPr>']
    return part('document', '<w:body>' + ''.join(bodies) + '</w:body>')

def make(filename, long=False):
    parts = {
        'document': content(long), 'styles': styles(),
        'numbering': part('numbering', '''<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>
        <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="390"/></w:tabs><w:ind w:left="390" w:hanging="390"/></w:pPr></w:lvl>
        <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2."/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="795"/></w:tabs><w:ind w:left="795" w:hanging="495"/></w:pPr></w:lvl>
        </w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'''),
        'comments': part('comments', '<w:comment w:id="0" w:author="Mina Ellis" w:initials="ME" w:date="2026-12-16T15:00:00Z">' + para(run('Which licenses require written consent from the vendor?')) + '</w:comment>'),
        'footnotes': part('footnotes', '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote><w:footnote w:id="1">' + para('<w:r><w:footnoteRef/></w:r>', run(' Retained records are listed in a separate schedule.')) + '</w:footnote>'),
        'footer1': part('ftr', para(run('Asset Purchase Agreement   |   '), field('PAGE', '1'))),
    }
    mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml'
    suffix = {'document':'document.main','footer1':'footer'}
    types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    types += ''.join(f'<Override PartName="/word/{key}.xml" ContentType="{mime}.{suffix.get(key,key)}+xml"/>' for key in parts) + '</Types>'
    document_rels = '<Relationships xmlns="' + PKG + '">' + ''.join(f'<Relationship Id="rId{i}" Type="{REL}/{suffix.get(key,key)}" Target="{key}.xml"/>' for i, key in enumerate(parts,1) if key != 'document') + '</Relationships>'
    rels = f'<Relationships xmlns="{PKG}"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="word/document.xml"/></Relationships>'
    with ZipFile(OUT / filename, 'w') as archive:
        for name, data in {'[Content_Types].xml':types, '_rels/.rels':rels, 'word/_rels/document.xml.rels':document_rels, **{f'word/{key}.xml':value for key,value in parts.items()}}.items():
            info = ZipInfo(name, (2026,12,16,0,0,0))
            archive.writestr(info, data, compress_type=ZIP_DEFLATED)

OUT.mkdir(exist_ok=True, parents=True)
make('northstar-acquisition.docx')
make('northstar-extended.docx', long=True)
