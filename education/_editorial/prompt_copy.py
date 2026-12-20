"""One success/failure clipboard handler for every actual prompt widget."""
from pathlib import Path
import re,json
HERE=Path(__file__).resolve().parent
PATTERN=r'document\.querySelectorAll\("\.cp"\)\.forEach\(function\(b\)\{.*?(?=var s=document\.querySelector\("\.share"\))'
def install_prompt_copy(page,path):
 if not re.search(r'<(?:button|a)\b[^>]*class="[^"]*\bcp\b',page):return page
 zh='/zh/'in path;script=(HERE/'prompt-copy.js.template').read_text().strip()
 for token,value in [('__OK__','已複製 ✓'if zh else'Copied ✓'),('__COPY__','複製'if zh else'Copy'),('__FAIL__','請選取提示文字，再手動複製'if zh else'Select the prompt and copy it manually')]:script=script.replace(token,json.dumps(value,ensure_ascii=False))
 result,n=re.subn(PATTERN,lambda m:script,page,count=1,flags=re.S)
 if n!=1:raise ValueError('Unknown prompt-copy widget handler: '+path)
 if 'Shared prompt-copy feedback containment'not in result:
  css='\n/* Shared prompt-copy feedback containment. */\n.ph{flex-wrap:wrap}.ph .cp{max-width:100%;white-space:normal;overflow-wrap:anywhere;min-height:44px}\n'
  result=result.replace('</style>',css+'</style>',1)
 return result
