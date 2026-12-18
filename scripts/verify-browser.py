"""Offline Chromium checks. Requires Playwright Chromium and PyMuPDF. Optional argument: extension ZIP."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
from tempfile import TemporaryDirectory
import shutil, json, sys, time
src=Path(__file__).resolve().parents[1]/'extension'
tmp=TemporaryDirectory(ignore_cleanup_errors=True)
ext=Path(tmp.name)/'ext'
out=Path(tmp.name)
if len(sys.argv)>1:
    import zipfile
    with zipfile.ZipFile(sys.argv[1]) as archive:
        archive.extractall(ext)
else:
    shutil.copytree(src,ext,ignore=shutil.ignore_patterns('_metadata'))
pw=sync_playwright().start()
ctx=pw.chromium.launch_persistent_context(str(Path(tmp.name)/'profile'),headless=True,channel='chromium',args=[f'--disable-extensions-except={ext}',f'--load-extension={ext}','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND'],locale='zh-CN', viewport={'width':1366,'height':768})
print('Browser',ctx.browser.version if ctx.browser else 'chromium')
def fixture(route):
    host=urlsplit(route.request.url).hostname
    if route.request.resource_type!='document': return route.abort()
    data={'chatgpt.com':'<div data-message-author-role="user">一杯热可可需要什么？</div><div data-message-author-role="assistant"><p class="markdown">准备牛奶和无糖可可粉，分两次加热，搅拌均匀后根据口味加少许糖。</p></div><textarea id="prompt-textarea"></textarea>',
          'gemini.google.com':'<user-query>有其他做法吗？</user-query><model-response><message-content>也可以用燕麦奶，把可可粉先调成糊，最后把热奶慢慢倒进去。</message-content></model-response><rich-textarea><div contenteditable="true" role="textbox"></div></rich-textarea>',
          'www.doubao.com':'<div data-testid="send_message"><div data-testid="message_text_content">只有用户在提问，还没有回答</div></div><textarea data-testid="chat_input_input"></textarea>',
          'chat.deepseek.com':'<div class="_9663006">请回答</div><div class="_4f9bf79"><div class="ds-markdown">测试回复</div></div><textarea id="chat-input"></textarea>'}
    if host not in data: return route.abort()
    route.fulfill(content_type='text/html; charset=utf-8',body='<meta charset="utf-8"><title>热可可的做法</title><style>body{font:17px/1.6 sans-serif;margin:25px}user-query,model-response,rich-textarea,message-content{display:block;margin:12px 0}textarea,[role=textbox]{display:block;width:90%;min-height:70px;border:1px solid #ccc}</style>'+data[host])
ctx.route('https://**/*',fixture)
worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=3500)
base=worker.url.rsplit('/',1)[0]
page=ctx.new_page()
page.set_default_timeout(6000)
errors=[]
page.on('pageerror',lambda e:errors.append(str(e)))
page.on('console',lambda m: print('console',m.type,m.text[:200]) if m.type=='error' else None)
page.goto(base+'/panel.html')
page.wait_for_timeout(350)
page.wait_for_selector('#slotL iframe.is-active')
page.wait_for_timeout(250)
def lang(p,language):
    p.evaluate("(v)=>document.querySelector('[data-lang-pref='+v+']').click()",language)
def size(p,w,h=720):p.set_viewport_size({'width':w,'height':h})
def frame(side):return page.locator('#slot'+side+' iframe.is-active').element_handle().content_frame()
def sel(side,name):
    click(page,'#select'+side)
    click(page,'#models'+side+' [value='+name+']')
    assert page.locator('#slot'+side+' iframe.is-active').get_attribute('data-platform')==name
    page.wait_for_timeout(160)
def click(p,selector):p.locator(selector).first.click()
def end():
    assert not errors,errors
    ctx.close()
    pw.stop()
    tmp.cleanup()

def test_pickers():
    for loc in ('zh','en'):
        lang(page,loc)
        names=['ChatGPT','Gemini','豆包' if loc=='zh' else 'Doubao','DeepSeek']
        for style in ('porcelain','ink','nightfall'):
            click(page,'#btnSettings')
            click(page,'button[data-style='+style+']')
            page.keyboard.press('Escape')
            for side in 'LR':
                trigger=page.locator('#select'+side)
                menu=page.locator('#models'+side)
                assert trigger.get_attribute('aria-label')==menu.get_attribute('aria-label')+' · '+names[side=='R']
                trigger.click()
                assert menu.locator('[role=option] span').all_text_contents()==names
                assert menu.locator('[aria-selected=true]').count()==1
                assert menu.locator('img').evaluate_all('imgs=>imgs.length===4 && imgs.every(i=>i.naturalWidth>0)')
                for w in [320,370,375,472,480,720,795,796,951,1241,1366]:
                    size(page,w)
                    assert menu.evaluate("""el=>[...el.children].every(opt=>{
                        const r=opt.getBoundingClientRect();
                        return r.left>0 && r.right<innerWidth && r.bottom<innerHeight &&
                          [4,r.width/2,r.width-4].every(x=>opt.contains(document.elementFromPoint(r.x+x,r.y+r.height/2)))
                    })"""),(loc,style,side,w)
                page.keyboard.press('End')
                assert page.evaluate('()=>document.activeElement.value==="deepseek"')
                page.keyboard.press('Escape')
                assert menu.is_hidden() and trigger.evaluate('el=>el===document.activeElement')
                assert trigger.inner_text()==names[side=='R']
    click(page,'#selectL')
    click(page,'#selectR')
    assert page.locator('#modelsL').is_hidden()
    frame('L').locator('textarea').click()
    assert page.locator('#modelsR').is_hidden()
    page.focus('#selectR')
    for k in ('ArrowDown','End','ArrowUp','Enter'): page.keyboard.press(k)
    assert page.locator('#selectR').inner_text()=='Doubao'
    lang(page,'zh')
    assert page.locator('#selectR').inner_text()=='豆包'
    page.reload()
    page.wait_for_function("()=>selectR.innerText==='豆包' && selectL.innerText==='ChatGPT'")
    page.emulate_media(reduced_motion='reduce')
    click(page,'#selectR')
    assert page.locator('#modelsR').evaluate("el=>getComputedStyle(el).animationName==='none'")
    page.keyboard.press('Tab')
    assert page.locator('#modelsR').is_hidden() and page.evaluate("()=>document.activeElement===reloadR")
    page.emulate_media(reduced_motion='no-preference')
    sel('R','gemini')
    page.reload()
    page.wait_for_timeout(650)
    print('PASS both menus, themes, language, viewport, keyboard, persistence, outside click and reduced motion')

def test_controls():
    page.bring_to_front()
    page.focus('#btnSettings')
    page.keyboard.press('Tab')
    assert not page.evaluate('()=>settingsPopover.contains(document.activeElement)')
    click(page,'#btnSettings')
    page.keyboard.press('Escape')
    assert page.evaluate('()=>document.activeElement===btnSettings && settingsPopover.inert')
    labels={'zh':['轻瓷','夜航','纸墨'],'en':['Porcelain','Nightfall','Ink & Paper']}
    assert page.evaluate("()=>document.documentElement.dataset.style==='nightfall'")
    frame('L').locator('textarea').fill('PRESERVE_ME')
    for loc in ['zh','en']:
        lang(page,loc)
        for style in ('porcelain','ink','nightfall'):
            click(page,'#btnSettings')
            assert page.locator('.appearance button').all_text_contents()==labels[loc]
            assert page.locator('.product-label').inner_text()==('AI Ping Pong' if loc=='en' else 'AI 乒乓球')
            click(page,'button[data-style='+style+']')
            page.wait_for_function("v=>document.documentElement.dataset.style===v",arg=style)
            page.keyboard.press('Escape')
            assert page.locator('.divider .action-btn').count()==(4 if style=='ink' else 0)
            for w in [320,375,480,640,796,800,951,1024,1161,1241,1366]:
                size(page,w)
                page.wait_for_timeout(55)
                assert page.evaluate("""()=>document.body.scrollWidth<=innerWidth && [...document.querySelectorAll('.action-btn,#btnSettings,#btnExport,.model-select,#sidebarR,#sidebarL')].every(b=>{
                    const r=b.getBoundingClientRect();
                    return [4,r.width/2,r.width-4].every(x=>b.contains(document.elementFromPoint(r.x+x,r.y+r.height/2)))
                })"""), (style,loc,w)
            size(page,1024)
            page.wait_for_timeout(80)
            b=page.locator('#splitter').bounding_box()
            page.mouse.move(b['x']+2,170)
            page.mouse.down()
            page.mouse.move(852,170,steps=8)
            page.mouse.up()
            assert page.evaluate("""()=>paneR.offsetWidth===280 && Math.abs(paneL.offsetWidth+paneR.offsetWidth+
                splitter.offsetWidth-panes.clientWidth)<=1 && !document.body.classList.contains('resizing')""")
            page.focus('#splitter')
            page.keyboard.press('Home')
            assert page.evaluate('()=>Math.abs(paneL.offsetWidth-paneR.offsetWidth)<=1')
    assert frame('L').locator('textarea').input_value()=='PRESERVE_ME'
    frame('L').locator('textarea').fill('')
    size(page,1366)
    lang(page,'zh')
    print('PASS controls, drag, keyboard and toolbar in both languages')

def send(btn='#btnShareLR'):
    click(page,btn)
    page.wait_for_function('()=>!btnShareLR.disabled')
    return page.locator('#toast').inner_text()

def test_chatgpt_virtual_turns():
    # Restored chats can pair a prompt and a reply in one row with no role or markdown classes.
    def turn(n, picture=False, ready=True):
        prompt='<img alt="PRIVATE_IMAGE">' if picture else f'<div data-user-message-bubble="true"><div dir="auto">Q{n}</div></div>'
        return f'''<div data-virtualized-turn=""><div class="group flex flex-col"><div>
          <div class="group/user-message"><div class="group/user-message">{prompt}
            <div class="turn-action-controls"><button aria-label="编辑消息">EDIT</button></div>
          </div></div>
          <div class="text-size-chat"><button>THINKING</button></div>
          <div dir="auto"><div><div dir="auto"><p>A{n}</p><ol><li>END{n}</li></ol></div></div></div>
        </div><div style="height:0"></div>
        {toolbar if ready else ""}</div></div>'''
    toolbar='<div class="turn-action-controls"><button aria-label="复制">COPY</button><button aria-label="朗读">READ</button></div>'
    faded=toolbar.replace('<div ', '<div style="opacity:0" ')
    conversation=turn(1).replace(toolbar,faded)+turn(2,picture=True)+turn(3)
    for direct in ('RL','LR'):
        sel(direct[0],'chatgpt')
        sel(direct[1],'gemini')
        source=frame(direct[0])
        target=frame(direct[1]).locator('[role=textbox]')
        def history(body):
            source.evaluate("""s=>{
              history.pushState({},'', '/c/restored-chat');
              document.body.innerHTML='<main><div class="thread-scroll-container">'+s+'</div></main><form><div contenteditable="true" class="ProseMirror"></div></form>';
            }""",body)
        for lang_id in ('zh','en'):
            lang(page,lang_id)
            history(conversation if lang_id=='zh' else conversation.replace('复制','Copy').replace('朗读','Read aloud'))
            for mode in ('Full','Share'):
                target.fill('')
                msg=send('#btn'+mode+direct)
                text=target.inner_text().strip()
                expected=['Q1','A1','END1','A2','END2','Q3','A3','END3'] if mode=='Full' else ['A3','END3']
                assert [w for w in text.split() if w in ('Q1','A1','END1','A2','END2','Q3','A3','END3')]==expected,(direct,mode,msg,text)
                assert not any(w in text for w in ('EDIT','THINKING','COPY','READ','PRIVATE_IMAGE')),text
                if mode=='Full': assert text.count('用户：' if lang_id=='zh' else 'User:')==2,text
        lang(page,'zh')
        for extra in (turn(4,ready=False),turn(4,picture=True,ready=False),turn(4).replace(toolbar,'<div class="turn-action-controls"></div>'),
                      turn(4)+'<button data-testid="stop-button">停止生成</button>'):
            history(conversation+extra)
            for mode in ('Full','Share'):
                target.fill('')
                msg=send('#btn'+mode+direct)
                reason='请等生成结束' if 'stop-button' in extra else '未找到对应回答'
                assert not target.inner_text().strip() and reason in msg,(direct,mode,msg)
    page.reload()
    page.wait_for_timeout(650)
    print('PASS paired ChatGPT turns, nested bodies, picture-only prompts, both directions and pending replies')

def test_chatgpt_history():
    first='<section data-turn="user">Q1</section><section data-turn="assistant"><p class="markdown">A1</p></section>'
    question='<section data-turn="user"><div data-user-message-bubble>Q2</div></section>'
    actions='<button data-testid="copy-turn-action-button" aria-label="复制">Copy</button><button data-testid="good-response-turn-action-button">Like</button>'
    reply='<article><div class="markdown">A2</div><div class="markdown">END2</div>'+actions+'</article>'
    hidden='<div style="display:none"><div data-message-author-role="assistant"></div></div>'
    blank='<div data-message-author-role="assistant"></div>'
    for direct in ('RL','LR'):
        sel(direct[0],'chatgpt')
        sel(direct[1],'gemini')
        source=frame(direct[0])
        target=frame(direct[1]).locator('[role=textbox]')
        def history(html):
            source.evaluate("""s=>{
                history.pushState({},'', '/c/history-test');
                document.body.innerHTML='<main>'+s+'</main><form><textarea id="prompt-textarea"></textarea></form>';
            }""",html)
        def relay(mode):
            target.fill('')
            message=send('#btn'+mode+direct)
            return target.inner_text().strip(),message
        two_turns=first+question+reply
        for body in (first+hidden,first+'<div data-turn="assistant" style="display:contents"></div>',
                     first+'<aside><button aria-label="停止生成">Task</button></aside><button data-testid="voice-stop-button"></button>',
                     two_turns,two_turns+blank,two_turns.replace('<article>', '<article dir="auto">'),
                     two_turns.replace('<article>', '<article>'+blank),
                     two_turns.replace('<article>', '<article>'+hidden),
                     two_turns.replace('article','div').replace('class="markdown"','class="MarkdownRoot-abc"')):
            history(body)
            for mode in ('Full','Share'):
                text,msg=relay(mode)
                expected=['Q1','A1','Q2','A2','END2'] if question in body else ['Q1','A1']
                if mode=='Share': expected=['A2','END2'] if question in body else ['A1']
                assert [word for word in text.split() if word in ('Q1','A1','Q2','A2','END2','Copy','Like')]==expected,(direct,mode,msg,text)
        for tail in (question,question+hidden,question+blank,question+'<article data-turn="assistant" style="height:20px"></article>',
                     question+'<article><div class="markdown"><pre>code<button aria-label="Copy"></button></pre></div></article>',
                     question+'<article aria-hidden="true"><p class="markdown">old branch</p>'+actions+'</article>',
                     question+reply.replace('<article>', '<article data-is-streaming="true">'),
                     question+reply+'<button data-testid="stop-button">停止生成</button>'):
            history(first+tail)
            for mode in ('Full','Share'):
                text,msg=relay(mode)
                if 'stop-button' in tail or 'data-is-streaming' in tail: reason='请等生成结束'
                elif 'height:20px' in tail: reason='未读到正文'
                else: reason='未找到对应回答'
                assert not text and reason in msg,(direct,mode,msg,text)
    page.reload()
    page.wait_for_timeout(650)
    print('PASS existing ChatGPT threads, mixed markup, hidden messages, unrelated controls and active generation in both directions')

def test_protection():
    a,b=frame('L'),frame('R')
    r=b.locator('[role=textbox]')
    a.evaluate("""()=>document.querySelector('.markdown').insertAdjacentHTML('afterend','<p class="markdown">不要煮沸。</p>')""")
    send()
    assert '可可粉' in r.inner_text() and '不要煮沸' in r.inner_text()
    r.fill('existing draft')
    send('#btnFullLR')
    assert r.inner_text().strip()=='existing draft'
    r.fill('')
    a.evaluate("""()=>document.body.insertAdjacentHTML('beforeend','<div data-message-author-role="user">pending</div><div data-message-author-role="assistant"></div><button data-testid="stop-button">停止生成</button>')""")
    send()
    assert not r.inner_text().strip()
    sel('L','doubao')
    send()
    assert not r.inner_text().strip()
    sel('L','chatgpt')
    a.evaluate("""()=>{document.querySelector('button').remove();document.querySelectorAll('[data-message-author-role=assistant]')[1].textContent='NEW_REPLY_01'}""")
    page.evaluate("""()=>{btnShareLR.click();selectR.click();modelsR.querySelector('[value=deepseek]').click()}""")
    page.wait_for_timeout(600)
    assert not r.inner_text().strip() and not frame('R').locator('textarea').input_value()
    ds=frame('R')
    ds.evaluate("""()=>document.body.insertAdjacentHTML('beforeend','<button onclick="window.searchClicked=true" aria-label="Search"><svg></svg></button>')""")
    click(page,'#sidebarR')
    page.wait_for_timeout(100)
    assert not ds.evaluate("()=>window.searchClicked")
    ds.evaluate("""()=>document.body.innerHTML='<textarea id=chat-input style="display:none"></textarea><textarea id=visible></textarea>'""")
    send()
    assert not ds.locator('#chat-input').input_value() and 'NEW_REPLY_01' in ds.locator('#visible').input_value()
    ds.evaluate("""()=>document.body.innerHTML='<textarea id=chat-input maxlength=12></textarea>'""")
    send()
    assert not ds.locator('textarea').input_value()
    ds.evaluate("""()=>{const e=document.querySelector('textarea');e.removeAttribute('maxlength');e.oninput=()=>e.value=e.value.slice(0,8)}""")
    assert '核对' in send()
    assert len(ds.locator('textarea').input_value())==8
    print('PASS pending, multipart, draft, switching, sidebar, visibility, maxlength, truncation')
    page.evaluate("()=>chrome.storage.local.remove('aiPingPongSelection')")
    page.reload()
    page.wait_for_timeout(650)

def capture():
    with ctx.expect_page(timeout=9000) as event:
        click(page,'#btnExport')
        if page.locator('#exportDialog').is_visible():
            assert page.locator('.sources input:checked').count()==2
            click(page,'#exportDialog button[value=ok]')
    p=event.value
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.wait_for_selector('.card',timeout=5000)
    return p

def test_capture():
    a,b=frame('L'),frame('R')
    page.wait_for_timeout(1250)
    a.evaluate("""()=>document.body.insertAdjacentHTML('beforeend','<div data-message-author-role="user">TestQ</div><div data-message-author-role="assistant"><pre><code>if ok:\\n    print(42)</code></pre></div>')""")
    b.evaluate("""()=>document.body.insertAdjacentHTML('beforeend','<user-query>TestQ</user-query><model-response>TestAnswer</model-response>')""")
    page.wait_for_timeout(800)
    keys=page.evaluate("async()=>Object.keys((await chrome.storage.local.get('aiPingPongObservedV2')).aiPingPongObservedV2||{})")
    assert len(keys)>=4 and all(len(k)==64 and 'TestQ' not in k for k in keys),keys
    a.evaluate("""()=>{document.body.insertAdjacentHTML('beforeend','<div data-message-author-role="user">Late question</div><div id="late" data-message-author-role="assistant"></div>');setTimeout(()=>document.getElementById('late').textContent='LateAnswer',500)}""")
    a.evaluate("""()=>{const box=document.querySelector('.markdown')
        const canvas=document.createElement('canvas')
        canvas.width=canvas.height=64
        for(let i=0;i<11;i++){
          const ctx=canvas.getContext('2d')
          ctx.fillStyle='rgb('+i+',20,40)'
          ctx.fillRect(0,0,64,64)
          const img=new Image()
          img.src=canvas.toDataURL()
          box.append(img)
        }
        box.append(document.createTextNode('AfterImages'))
    }""")
    p=capture()
    assert p.locator('.card-content img').count()==10
    assert '超出上限 1' in p.locator('#captureBanner').inner_text()
    assert p.locator('.card-content img').first.evaluate("el=>el.parentElement.lastElementChild.textContent.includes('AfterImages')")
    assert 'LateAnswer' in p.locator('#timeline').inner_text()
    assert '    print(42)' in p.locator('.card-code').text_content()
    p.fill('#docTitleInput','A test edited')
    p.locator('.ctrl-check input').first.uncheck()
    sel('L','deepseek')
    page.bring_to_front()
    q=capture()
    assert 'LateAnswer' not in q.locator('#timeline').inner_text()
    assert p.url!=q.url
    p.reload()
    p.wait_for_selector('.card.excluded')
    assert p.input_value('#docTitleInput')=='A test edited'
    p.close()
    q.close()
    page.bring_to_front()
    click(page,'#btnSettings')
    page.once('dialog',lambda d:d.accept())
    click(page,'#clearLocal')
    page.wait_for_function("""async()=>!Object.keys(await chrome.storage.local.get(null)).some(k=>/^aiPingPong(Observed|ExportDraft)/.test(k))""")
    print('PASS timestamps, late reply, code, background opt-in, draft isolation, clear')

test_pickers()
test_controls()
test_chatgpt_virtual_turns()
test_chatgpt_history()
test_protection()
test_capture()
import pymupdf as fitz
p=ctx.new_page()
p.on('pageerror',lambda e:errors.append(str(e)))
p.set_default_timeout(3000)
def show(items,title='示例讨论'):
    p.goto("about:blank")
    page.evaluate("()=>chrome.storage.local.remove(\'aiPingPongExportDraft:test:view\')")
    page.evaluate("(d)=>chrome.storage.local.set({'aiPingPongExportDraft:test':d,aiPingPongLang:'zh'})",dict(title=title,items=items,createdAt='2026-12-13T03:00:00Z'))
    p.goto(base+'/export.html?id=test')
    p.wait_for_selector('.card')
def png(name):
    with p.expect_download(timeout=5000) as event:
        click(p,'#btnDownloadPng')
    event.value.save_as(out/(name+'.png'))
def pdf():
    with fitz.open(stream=p.pdf(format='A4',print_background=True),filetype='pdf') as doc:
        return ' '.join(pg.get_text() for pg in doc)
def ai(n,plat,txt,**more):
    return dict(id='m'+str(n),role='assistant',platform=plat.lower(),platformLabel=plat,platformColor='#4199ee' if plat=='Gemini' else '#00a273',text=txt,included=True,**more)
show([ai(1,'Gemini','COCOA_7315 不想出现在导出的第一条答复。UNIQUE_BODY'),ai(2,'ChatGPT','建议把牛奶换成燕麦奶。',replyTo=dict(platform='gemini',platformLabel='Gemini',targetId='m1',platformColor='#4199ee',snippet='COCOA_7315 不想出现在导出的第一条答复。')),ai(3,'Gemini','第二条无关内容。'),ai(4,'ChatGPT','最后可以加一点糖。')])
p.locator('.ctrl-check input').first.uncheck()
assert not p.locator('.reply-badge').count() and 'COCOA_7315' not in pdf()
p.locator('.pill-main').filter(has_text='ChatGPT').first.click()
assert 'COCOA_7315' not in p.locator('#sheet').text_content() and 'Gemini' not in pdf()
assert p.locator('.card').first.locator('.ctrl-btn').last.is_disabled()
p.locator('.pill-wrap').filter(has_text='ChatGPT').locator('.pill-jump').click()
assert p.locator('.card').count()==2
for loc in ['zh','en']:
    lang(p,loc)
    for style in ('porcelain','ink','nightfall'):
        size(p,1251)
        click(p,'#btnOptions')
        click(p,'button[data-style='+style+']')
        p.keyboard.press('Escape')
        for tab in (page,p):
            tab.wait_for_function("s=>document.documentElement.dataset.style===s",arg=style)
        assert p.locator('.imprint').inner_text()==('AI Ping Pong' if loc=='en' else 'AI 乒乓球')
        assert p.evaluate("()=>getComputedStyle(sheetTitle).color!==getComputedStyle(document.querySelector('.sheet-head')).backgroundColor")
        assert 'COCOA_7315' not in pdf() and 'Gemini' not in pdf()
        for w in [320,375,480,640,800,901,1024,1251,1366]:
            size(p,w)
            p.wait_for_timeout(55)
            assert p.evaluate("""()=>document.documentElement.scrollWidth<=innerWidth && [btnDownloadPng,btnCopyPng,btnPrintPdf,btnOptions,docTitleInput].every(el=>{
                const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
            })"""),(style,loc,w)
        for tone in ('dark','light'):
            click(p,'.seg-btn[data-card-theme='+tone+']')
            png(style+tone)
            assert (out/(style+tone+'.png')).read_bytes()[:4]==b'\x89PNG'
        if style=='ink':
            p.reload()
            p.wait_for_selector('.card')
            p.wait_for_function("()=>document.documentElement.dataset.style==='ink'")
            assert p.locator('.card').count()==2
print('PASS cross-tab appearance, localized labels, stored preference and filtered images')
p.evaluate("""()=>{window.calls=[];const old=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(...args){window.calls.push(args[0]);return old.apply(this,args)}}""")
png('filtered')
assert p.evaluate("()=>calls.some(s=>s.includes('燕麦奶')) && !calls.some(s=>s.includes('COCOA_7315'))")
show([ai(1,'ChatGPT','12 列',blocks=[dict(type='table',headers=['第'+str(i)+'列' for i in range(1,13)],rows=[['C'+str(i) for i in range(1,13)]])])],'12 列测试')
png('wide')
assert 'C12' in pdf()
from struct import unpack
assert unpack('>I',(out/'wide.png').read_bytes()[16:20])[0]>=2600
print('PASS filtered PDF and PNG, 12-column table, export toolbar')
p.close()
page.bring_to_front()
page.reload()
page.wait_for_timeout(800)
import itertools
fixtures={
'chatgpt': ('[data-message-author-role=user]','.markdown','textarea'),
'gemini': ('user-query','message-content','[role=textbox]'),
'doubao': ('[data-testid=send_message] [data-testid=message_text_content]','[data-testid=receive_message] [data-testid=message_text_content]','textarea'),
'deepseek': ('div._9663006','.ds-markdown','textarea')}
for side in 'LR':
    for plat, (ur,ar,ip) in fixtures.items():
        sel(side,plat)
        f=frame(side)
        if plat=='doubao':
            f.evaluate("""()=>document.querySelector('textarea').insertAdjacentHTML('beforebegin','<div data-testid="receive_message"><div data-testid="message_text_content"></div></div>')""")
        f.locator(ur).evaluate("(e,v)=>e.textContent=v",'Question_'+plat+side)
        f.locator(ar).evaluate("(e,v)=>e.textContent=v",'Answer_'+plat+side+'_Chocolate_is_ready.')
        f.evaluate("""()=>{window.count=0;document.addEventListener('keydown',ev=>{if(ev.key==='Enter')window.count++})}""")
for v in ('zh','en'):
    lang(page,v)
    success=0
    total=0
    for i,(a,b) in enumerate(itertools.combinations(fixtures.keys(),2)):
        style=('nightfall','porcelain','ink')[i%3]
        click(page,'#btnSettings')
        click(page,'button[data-style='+style+']')
        page.wait_for_function("s=>document.documentElement.dataset.style===s",arg=style)
        page.keyboard.press('Escape')
        sel('L',a)
        sel('R',b)
        for direct,mode in itertools.product(['LR','RL'],['Share','Full']):
            source, dest= (a,b) if direct=='LR' else (b,a)
            target=frame(direct[1])
            el=target.locator(fixtures[dest][2])
            el.fill('')
            click(page,'#btn'+mode+direct)
            page.wait_for_function("()=>!btnShareLR.disabled")
            res=el.evaluate('e=>e.tagName==="TEXTAREA" ? e.value : e.innerText')
            total+=1
            if ('Answer_'+source+direct[0] in res and (('Question_'+source+direct[0] in res)==(mode=='Full')) and (('请' in res) if v=='zh' else ('Please' in res)) and target.evaluate('()=>window.count===0') and page.locator('#toast').get_attribute('class')==''):
                success+=1
            else:print('bad',v,a,b,mode,direct,res[:140],page.locator('#toast').text_content())
            el.fill('')
    print('matrix',v,success,total)
    assert success==total==24

end()
