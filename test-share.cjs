const fs=require("fs"),vm=require("vm"),assert=require("assert");
const html=fs.readFileSync("index.html","utf8"), code=html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(code);
const ctx={document:{},console,localStorage:{getItem(){return null}}};vm.createContext(ctx);vm.runInContext(code.replace(/render\(\);\s*$/,""),ctx);
function el(role,text,children=[]){return {role,innerText:text,contains(x){return children.includes(x)},matches(){return role==="user"}}}
const u=el("user","Question one"),a=el("assistant","First response"),u2=el("user","Question two"),a2=el("assistant","Last response");
for(const platform of ["chatgpt","gemini"]){
 const child=el("assistant","nested"),outer=el("assistant","Last response",[child]);
 const nodes=platform==="gemini"?[a,outer,child]:[a,a2];
 const doc={querySelectorAll(s){return s==='model-response, message-content'||s.includes('MarkdownRoot-')?nodes:[u,a,u2,a2]}};
 assert.equal(vm.runInNewContext(ctx.extractScript(platform,false),{document:doc}),"Last response");
 const full=vm.runInNewContext(ctx.extractScript(platform,true),{document:doc});
 assert(full.includes("Question one")&&full.includes("Last response")&&full.includes("First response"));
 assert.equal(vm.runInNewContext(ctx.extractScript(platform,false),{document:{querySelectorAll:()=>[]}}),"");
 console.log(platform+" last/full/empty PASS");
}
for(const platform of ["doubao","deepseek"]){
 const doc={querySelectorAll(s){
   if(platform==="doubao" && s==='[data-testid="receive_message"]') return [a,a2];
   if(platform==="deepseek" && s.startsWith('.ds-markdown')) return [a,a2];
   return [u,a,u2,a2];
 }};
 assert.equal(vm.runInNewContext(ctx.extractScript(platform,false),{document:doc}),"Last response");
 const full=vm.runInNewContext(ctx.extractScript(platform,true),{document:doc});
 assert(full.includes("USER:\nQuestion one")&&full.includes("ASSISTANT:\nLast response"));
 console.log(platform+" last/full simulated PASS");
}
for(const val of ["draft",""]){
 let inserted=0,el={innerText:val,focus(){}};
 const doc={querySelectorAll:()=>[el],execCommand(){inserted++;return true}};
 const result=vm.runInNewContext(ctx.insertScript("test answer",false),{document:doc});
 assert.equal(result,val?"DRAFT":"OK");assert.equal(inserted,val?0:1);
}
console.log("draft protection and insert PASS");
{
 let inserted=0;
 const editor={innerText:"",focus(){}};
 const doc={querySelectorAll:s=>s==='div.tiptap.ProseMirror[contenteditable="true"]'?[editor]:[],execCommand(){inserted++;return true}};
 assert.equal(vm.runInNewContext(ctx.insertScript("test answer",false,"doubao"),{document:doc}),"OK");
 assert.equal(inserted,1);
 editor.innerText="existing draft";
 assert.equal(vm.runInNewContext(ctx.insertScript("test answer",false,"doubao"),{document:doc}),"DRAFT");
 assert.equal(inserted,1);
 console.log("Doubao editor selection and draft protection PASS");
}
{
 let inserted=0;
 const editor={value:"",focus(){}};
 const doc={querySelectorAll:s=>s==='textarea[placeholder*="DeepSeek"]'?[editor]:[],execCommand(){inserted++;return true}};
 assert.equal(vm.runInNewContext(ctx.insertScript("test answer",false,"deepseek"),{document:doc}),"OK");
 editor.value="existing draft";
 assert.equal(vm.runInNewContext(ctx.insertScript("test answer",false,"deepseek"),{document:doc}),"DRAFT");
 assert.equal(inserted,1);
 console.log("DeepSeek editor selection and draft protection PASS");
}
assert(!/claude|copilot|<iframe|fetch\(/i.test(html));
assert(!/\.click\(|submit\(/i.test(ctx.insertScript("test", false, "chatgpt")));
console.log("static prohibited patterns PASS");
