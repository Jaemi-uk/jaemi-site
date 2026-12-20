"""Article-only author identity and generic membership return, with no policy-date mutation."""
import re,json,html
from urllib.parse import urlsplit,urlencode
PERSON={'@type':'Person','name':'Jaemi N.','location':{'@type':'Place','name':'UK'}}
PUBLISHER={'@type':'Organization','@id':'https://jaemispace.com/education/#org','name':'Jaemi Education','url':'https://jaemispace.com/education/'}
def membership_return(page,url,zh):
 def region(m):
  def link(n):
   attrs=n[1];label=html.unescape(re.sub('<[^>]+>','',n[2])).strip().casefold()
   if label not in {'sign in','join free','免費加入','登入','免費註冊','加入免費會員'}:return n[0]
   match=re.search(r'href="([^"]+)"',attrs)
   if not match:return n[0]
   old=urlsplit(html.unescape(match[1]))
   if old.path not in {'/member/','/member/zh/'}:return n[0]
   member='/member/'+('zh/'if zh else'')+'?'+urlencode({'next':url,'return':url})+('#login'if old.fragment=='login'else'')
   attrs=attrs[:match.start(1)]+html.escape(member,quote=True)+attrs[match.end(1):]
   if 'data-member-current='not in attrs:attrs+=' data-member-current="true"'
   return '<a'+attrs+'>'+n[2]+'</a>'
  return re.sub(r'<a(\s[^>]*?)>(.*?)</a>',link,m[0],flags=re.S)
 return re.sub(r'<header\b[^>]*class="top".*?</header>|<footer\b.*?</footer>',region,page,flags=re.S)
def article_identity(page,path):
 url='https://jaemispace.com/'+path.removesuffix('index.html');zh='/zh/'in path
 page=membership_return(page,url,zh)
 def schema(m):
  obj=json.loads(m[1])
  for item in obj.get('@graph',[obj]):
   if item.get('@type')=='Article':item['author']=PERSON;item['publisher']=PUBLISHER
  return '<script type="application/ld+json">'+json.dumps(obj,ensure_ascii=False)+'</script>'
 page=re.sub(r'<script type="application/ld\+json">(.*?)</script>',schema,page,flags=re.S)
 if not re.search(r'<span[^>]*>\s*(?:By |作者：)Jaemi N\.</span>',page):
  label='作者：Jaemi N.'if zh else'By Jaemi N.'
  page,n=re.subn(r'(<header class="uh".*?<div class="um">)',lambda m:m[1]+'<span class="article-byline">'+label+'</span>',page,count=1,flags=re.S)
  assert n==1,'Unknown article header for byline '+path
 if re.search(r'<meta name="author"',page):page=re.sub(r'(<meta name="author" content=")[^"]*(")',lambda m:m[1]+'Jaemi N.'+m[2],page)
 else:page=page.replace('</head>','<meta name="author" content="Jaemi N.">\n</head>',1)
 # Presentation-only: long route matrices stay within the article viewport.
 if 'Article identity and table containment'not in page:
  css='\n/* Article identity and table containment. */\n.abody{min-width:0}.abody .table-wrap{max-width:100%;overflow-x:auto}.abody .table-wrap table{min-width:480px;width:100%;border-collapse:collapse}.abody pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%}.abody a{overflow-wrap:anywhere}\n'
  page=page.replace('</style>',css+'</style>',1)
 return page
