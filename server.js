require('dotenv').config();
const express=require('express'),mongoose=require('mongoose'),session=require('express-session'),MongoStore=require('connect-mongo'),bcrypt=require('bcryptjs'),{rateLimit}=require('express-rate-limit');
const path=require('path'),{randomBytes}=require('crypto'),app=express();
const {MONGO_URI,SESSION_SECRET,ADMIN_PASSWORD,GOOGLE_CLIENT_ID,NODE_ENV}=process.env;
const hasAdminConfig=Boolean(SESSION_SECRET&&SESSION_SECRET.length>=32&&ADMIN_PASSWORD&&ADMIN_PASSWORD.length>=12);
if(NODE_ENV==='production')app.set('trust proxy',1);
app.disable('x-powered-by');
app.use(express.json({limit:'16kb'}));
const sessionOptions={secret:hasAdminConfig?SESSION_SECRET:randomBytes(32).toString('hex'),resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'strict',secure:NODE_ENV==='production',maxAge:3600000}};
if(MONGO_URI)sessionOptions.store=MongoStore.create({mongoUrl:MONGO_URI});
app.use(express.static(path.join(__dirname,'public')));
app.use(session(sessionOptions));
const kinds=['enquiry','quotation','order','service','portfolio','review'],statuses=['New','In progress','Completed','Published','Draft'];
const Record=mongoose.models.Record||mongoose.model('Record',new mongoose.Schema({kind:{type:String,enum:kinds,required:true},name:{type:String,required:true,maxlength:200},email:{type:String,maxlength:254},message:{type:String,maxlength:4000},status:{type:String,enum:statuses,default:'New'}},{timestamps:true}));
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const data=b=>({name:clean(b?.name,200),email:clean(b?.email,254),message:clean(b?.message,4000)});
const wrap=f=>(q,s,n)=>Promise.resolve(f(q,s)).catch(n);
const auth=(q,s,n)=>q.session?.admin?n():s.status(401).json({error:'Login required'});
let hash,initPromise;
async function initialize(){
 if(!MONGO_URI)throw Object.assign(new Error('Database is not configured'),{status:503});
 if(!initPromise)initPromise=(async()=>{
  if(mongoose.connection.readyState!==1)await mongoose.connect(MONGO_URI);
  if(ADMIN_PASSWORD&&ADMIN_PASSWORD.length>=12)hash=await bcrypt.hash(ADMIN_PASSWORD,12);
  if(!await Record.exists({kind:'service'}))await Record.insertMany([
   ['Search Engine Optimization','Improve organic visibility'],
   ['Social Media Marketing','Connect with your audience'],
   ['Content Marketing','Create meaningful content'],
   ['Paid Advertising','Google Ads and Meta Ads']
  ].map(([name,message])=>({kind:'service',name,message,status:'Published'})));
 })().catch(e=>{initPromise=null;throw e});
 return initPromise;
}
app.use('/api',(q,s,n)=>{if(['POST','PUT','DELETE'].includes(q.method)&&q.get('sec-fetch-site')==='cross-site')return s.sendStatus(403);n()});
app.get('/api/config',(q,s)=>s.json({googleClientId:GOOGLE_CLIENT_ID||''}));
app.get('/api/health',wrap(async(q,s)=>{await initialize();s.json({database:mongoose.connection.readyState===1})}));
app.get('/api/catalog',wrap(async(q,s)=>{await initialize();s.json(await Record.find({kind:{$in:['service','portfolio','review']},status:'Published'}).select('kind name message'))}));
app.post('/api/contact',rateLimit({windowMs:600000,limit:15}),wrap(async(q,s)=>{await initialize();const d=data(q.body);if(!d.name||!d.message||!/^\S+@\S+\.\S+$/.test(d.email))return s.status(400).json({error:'Valid name, email and message required'});await Record.create({...d,kind:q.body.kind==='quotation'?'quotation':'enquiry'});s.status(201).json({ok:true})}));
app.post('/api/login',rateLimit({windowMs:900000,limit:10}),wrap(async(q,s)=>{if(!hasAdminConfig)return s.status(503).json({error:'Admin login is not configured'});await initialize();if(!hash||!await bcrypt.compare(clean(q.body.password,200),hash))return s.status(401).json({error:'Invalid password'});q.session.regenerate(e=>{if(e)return s.sendStatus(500);q.session.admin=true;q.session.save(e=>e?s.sendStatus(500):s.json({ok:true}))})}));
app.post('/api/logout',(q,s)=>q.session.destroy(()=>s.json({ok:true})));
app.get('/api/admin',auth,wrap(async(q,s)=>{await initialize();s.json(await Record.find().sort({createdAt:-1}))}));
app.post('/api/admin',auth,wrap(async(q,s)=>{await initialize();s.status(201).json(await Record.create({...data(q.body),kind:q.body.kind,status:q.body.status}))}));
app.put('/api/admin/:id',auth,wrap(async(q,s)=>{await initialize();const r=await Record.findByIdAndUpdate(q.params.id,{...data(q.body),status:q.body.status},{new:true,runValidators:true});if(!r)return s.sendStatus(404);s.json(r)}));
app.delete('/api/admin/:id',auth,wrap(async(q,s)=>{await initialize();await Record.findByIdAndDelete(q.params.id);s.json({ok:true})}));
app.use((e,q,s,n)=>{const databaseError=/mongoose|mongo|topology|server selection|buffering timed out/i.test(`${e.name||''} ${e.message||''}`);console.error('API_ERROR',e.name||'ApplicationError',e.message||'');const status=e.status||(databaseError?503:(e.name==='ValidationError'||e.name==='CastError'?400:500));const message=e.status===503?'Service configuration incomplete':databaseError?'Database connection failed. Check the database connection and deployment logs.':'Request could not be completed';s.status(status).json({error:message})});
if(require.main===module&&!process.env.VERCEL)initialize().then(()=>app.listen(process.env.PORT||3000)).catch(e=>{console.error(e.message);process.exit(1)});
module.exports=app;
