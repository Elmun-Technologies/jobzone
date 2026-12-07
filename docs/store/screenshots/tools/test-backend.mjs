// Store-screenshot test backend — a tiny stand-in for the Supabase REST API
// that serves sample vacancies from made-up companies, so the store
// screenshots show a filled app. It is a docs tool only: no app build points
// at it unless built with SUPABASE_URL=http://localhost:54329 for
// docs/store/screenshots/make.sh. Run: node test-backend.mjs
import http from "node:http";
const now = Date.now();
const H = 3600e3;
const companies = [
  ["c1","Yashil Savdo",true],["c2","Koʻk Ombor",true],["c3","Samarqand Oshxonasi",true],["c4","Sharq Elektr",false],
  ["c5","Bozor Plyus",false],["c6","Tezkor Yetkazish",true],["c7","Lavash Ustaxonasi",false],["c8","Mustahkam Qurilish",true],
];
const T = [
  ["Omborchi","c2","Logistika va ombor","Toshkent",6000000,8000000,"6_1",true,false],
  ["Kassir","c1","Savdo va sotuv","Toshkent",4500000,5500000,"2_2",false,true],
  ["Oshpaz yordamchisi","c3","Restoran va kafe","Samarqand",4000000,null,"6_1",false,false],
  ["Kuryer (velosiped)","c6","Kuryerlik va yetkazib berish","Toshkent",7000000,12000000,null,false,false],
  ["Elektrik","c4","Ishlab chiqarish","Toshkent viloyati",6500000,9000000,"5_2",false,false],
  ["Sotuvchi-konsultant","c5","Savdo va sotuv","Buxoro",4200000,5000000,"6_1",false,true],
  ["Farrosh","c1","Tozalash xizmati","Toshkent",3200000,3800000,"2_2",false,true],
  ["Haydovchi (C toifa)","c8","Haydovchilar va transport","Andijon",8000000,11000000,"6_1",false,false],
  ["Qurilish ishchisi","c8","Qurilish va ta'mirlash","Namangan",5500000,7500000,"6_1",false,false],
  ["Lavash ustasi","c7","Restoran va kafe","Toshkent",5000000,6500000,"2_2",true,false],
  ["Hamshira","c4","Tibbiyot","Farg'ona",4800000,null,"5_2",true,true],
  ["Yuk tashuvchi","c2","Logistika va ombor","Toshkent",5000000,6000000,"4_4",true,false],
];
const coords = {"Toshkent":[41.31,69.27],"Samarqand":[39.65,66.96],"Buxoro":[39.77,64.42],"Andijon":[40.78,72.34],"Namangan":[41.0,71.67],"Farg'ona":[40.38,71.78],"Toshkent viloyati":[41.2,69.5]};
const jobs = T.map(([title,cid,cat,city,mn,mx,sched,night,women],i)=>{
  const c=companies.find(x=>x[0]===cid); const [la,ln]=coords[city];
  return {id:`00000000-0000-4000-8000-0000000000${String(i+10)}`,status:"open",title,description:"Ish haqida batafsil.",
  company_id:cid,company_name:c[1],company_logo_url:null,company_is_verified:c[2],category_name:cat,job_type:i%5===3?"part_time":"full_time",
  experience_level:i%3===0?"entry":"mid",working_model:"onsite",schedule_pattern:sched,city,country:"O'zbekiston",lat:la+((i*7)%10-5)/200,lng:ln+((i*3)%10-5)/200,
  salary_min:mn,salary_max:mx,currency:"UZS",salary_period:"month",salary_gross:false,skills_required:[],night_shift:night,women_friendly:women,
  disability_friendly:false,formalization:i%2?"employment_contract":null,education_required:null,work_hours:null,driver_licenses:[],languages:[],
  contact_phone:null,show_phone_on_listing:false,posted_at:new Date(now-i*2.3*H).toISOString(),expires_at:null,boost_active:false,boost_kind:null,
  applicants_count:i*3,require_cover_letter:false,screening_questions:[]};
});
const cats=[["Logistika va ombor","logistika"],["Savdo va sotuv","savdo"],["Restoran va kafe","restoran"],["Kuryerlik va yetkazib berish","kuryer"],
 ["Ishlab chiqarish","ishlab-chiqarish"],["Tozalash xizmati","tozalash"],["Haydovchilar va transport","haydovchi"],["Qurilish va ta'mirlash","qurilish"],
 ["Tibbiyot","tibbiyot"],["IT va dasturlash","it"],["Ta'lim","talim"]].map(([name,slug],i)=>({id:"cat"+i,name,slug,banner_url:null,icon:null,sort_order:i,is_active:true}));
const extra = {"IT va dasturlash":14,"Ta'lim":9};
http.createServer((req,res)=>{
  const _wh=res.writeHead.bind(res);
  res.writeHead=(c,h={})=>_wh(c,{...h,"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*","access-control-expose-headers":"content-range"});
  if(req.method==="OPTIONS"){res.writeHead(204);return res.end();}
  const u=new URL(req.url,"http://x"); const p=u.pathname; if(req.method!=="OPTIONS") console.log(req.method, decodeURIComponent(req.url).slice(0,200), req.headers.accept);
  const head=req.method==="HEAD";
  const send=(arr,total)=>{res.writeHead(200,{"content-type":"application/json","content-range":`0-${Math.max(arr.length-1,0)}/${total??arr.length}`});res.end(head?"":JSON.stringify(arr));};
  const USER={id:"11111111-1111-4111-8111-111111111111",aud:"authenticated",role:"authenticated",email:"test@example.com",app_metadata:{provider:"email"},user_metadata:{full_name:"Aziz Karimov"},created_at:"2026-01-01T00:00:00Z"};
  const AUTHZ=req.headers.authorization||""; const ROLE=AUTHZ.includes("employer")||AUTHZ.includes("admin")?"employer":"job_seeker";
  if(p==="/auth/v1/user" && AUTHZ.includes("fakejwt")){res.writeHead(200,{"content-type":"application/json"});return res.end(JSON.stringify(AUTHZ.includes("admin")?{...USER,app_metadata:{provider:"email",role:"admin"}}:USER));}
  if(p.startsWith("/auth/")){res.writeHead(401,{"content-type":"application/json"});return res.end('{"message":"no"}');}
  if(p==="/rest/v1/profiles"){const one={id:USER.id,role:ROLE,full_name:"Aziz Karimov",onboarding_complete:true,city:"Toshkent",headline:"Omborchi",phone:"+998901234567",languages:[],desired_positions:["Omborchi"]};const acc=(req.headers.accept||"");res.writeHead(200,{"content-type":"application/json","content-range":"0-0/1"});return res.end(head?"":JSON.stringify(acc.includes("vnd.pgrst.object")?one:[one]));}
  if(p==="/rest/v1/rpc/feed_category_counts"){const m={};for(const j of jobs)m[j.category_name]=(m[j.category_name]||0)+1;return send(Object.entries(m).map(([category_name,open_jobs])=>({category_name,open_jobs:open_jobs*37})));}
  if(p==="/rest/v1/job_feed"){
    const sel=u.searchParams.get("select")||"";
    if(sel==="category_name"){ const rows=[...jobs.map(j=>({category_name:j.category_name}))]; for(const [k,v] of Object.entries(extra)) for(let i=0;i<v;i++) rows.push({category_name:k}); for(let i=0;i<40;i++) rows.push({category_name:cats[i%4].name}); return send(rows);}
    if(sel==="city") return send(jobs.map(j=>({city:j.city})));
    let out=jobs; const id=u.searchParams.get("id"); if(id) out=jobs.filter(j=>"eq."+j.id===id);
    const lim=Number(u.searchParams.get("limit")||out.length); 
    return send(out.slice(0,lim), head ? 12480 : out.length);
  }
  if(p==="/rest/v1/job_categories") return send(cats);
  if(p==="/rest/v1/telegram_channels") return send([
    {id:"t1",category_id:null,region:null,chat_id:"@yolla_ish",title:"Yollla — Ish",job_categories:null},
    {id:"t2",category_id:"cat0",region:null,chat_id:"@yolla_ombor",title:"Yollla — Ombor",job_categories:{name:"Logistika va ombor"}},
    {id:"t3",category_id:"cat2",region:null,chat_id:"@yolla_oshxona",title:"Yollla — Oshxona",job_categories:{name:"Restoran va kafe"}},
    {id:"t4",category_id:null,region:"Samarqand",chat_id:"@yolla_samarqand",title:"Yollla — Samarqand",job_categories:null},
    {id:"t5",category_id:null,region:"Toshkent shahri",chat_id:"@yolla_toshkent",title:"Yollla — Toshkent",job_categories:null}]);
  if(p==="/rest/v1/companies" && (req.headers.accept||"").includes("vnd.pgrst.object")){res.writeHead(200,{"content-type":"application/json"});return res.end(JSON.stringify({id:"c1",name:"Koʻk Ombor",owner_id:USER.id,is_verified:true,logo_url:null,city:"Toshkent"}));}
  if(p==="/rest/v1/companies" && u.searchParams.get("owner_id")) return send([{id:"c1",name:"Koʻk Ombor",owner_id:USER.id,is_verified:true,logo_url:null,city:"Toshkent",description:"Onlayn savdo platformasi",industry:"Savdo"}]);
  if(p==="/rest/v1/jobs") return send(jobs.slice(0,4).map(j=>({...j,company_id:"c1"})));
  if(p==="/rest/v1/companies") return send(companies.map(([id,name,v])=>({id,name,is_verified:v,logo_url:null})));
  if(p.startsWith("/rest/v1/rpc/")) return send([]);
  return send([]);
}).listen(54329,()=>console.log("fake up"));
