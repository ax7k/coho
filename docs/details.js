const NUMBER_WORDS = new Set([
  "zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen",
  "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
  "صفر", "واحد", "واحدة", "اثنان", "اثنين", "اثنتان", "اثنتين", "ثلاثة", "ثلاث", "اربعة",
  "اربع", "خمسة", "خمس", "ستة", "ست", "سبعة", "سبع", "ثمانية", "ثمان",
  "تسعة", "تسع", "عشرة", "عشر", "عشرون", "ثلاثون", "اربعون", "خمسون",
  "ستون", "سبعون", "ثمانون", "تسعون",
]);

// Common given names. Words that are also everyday English (will, mark, may, dean, said) are left out
// so plain sentences are not flagged. They are in AMBIGUOUS below and count as names only in context.
// This list decides the label, not the catch: an unlisted name is still flagged by its capital letter.
const GIVEN = new Set(`ahmed ahmad mohamed mohammed mohammad muhammad mohamad mahmoud mahmood mustafa mostafa omar umar
othman osman ali hassan hasan hussein hussain husain khalid khaled abdullah abdulla abdulaziz abdulrahman abdelrahman abdul
ibrahim ismail yousef yusuf youssef yousif yaqoub hamad hamed hamid hamza hani hadi hazem hisham faisal faysal fahad fahd
saeed saud sultan salem salim saleh salman sami samir tariq tarek talal waleed walid yasser yasir zayed zaid ziad nasser
nasir nabil nader naser majid majed mansour mansoor marwan mazen rashid rashed rami ramy rayan karim kareem jamal jaber
jassim bilal bassam anas amir ameer amr adel adil adnan ayman aymen essa issa eissa imran irfan khalifa mubarak obaid saif
suhail sohail tamer wael yahya younes younis zakaria fatima fatma fatimah aisha aysha ayesha maryam mariam noura nora noor
nour huda hind hessa hamda latifa layla leila laila lina lama lamia maha mona muna reem rima rana rania raghad sara sarah
salma samira sana shamma amal amina amna asma aya dana dina eman iman farah ghada hala hana hanan haya heba hiba jawaher
khadija khawla lubna maitha mahra meera mira nada nadia najla nawal rawan ruba sahar salama shahd suha wafa yasmin yasmine
yasmeen zainab zeinab zahra zeina raj rahul rohit rohan ravi vijay vikram arjun anil amit ajay sanjay suresh ramesh rajesh
mahesh dinesh ganesh deepak ashok arun karthik naveen nikhil pradeep prakash sachin sandeep sunil varun vivek priya pooja
neha anjali divya kavita lakshmi meena nisha rekha shreya sneha sunita swati aditi ananya ishaan aarav kabir farhan faizan
usman asad arslan junaid kashif nadeem naveed rizwan saad shahid tahir waqas zeeshan zubair hira maham mehwish sadia sidra
zara james john robert michael david william richard joseph thomas charles christopher daniel matthew anthony stephen steven
andrew joshua kevin brian george edward ronald timothy jason jeffrey ryan jacob nicholas eric jonathan justin scott brandon
benjamin samuel gregory alexander patrick jack dennis tyler aaron jose adam henry nathan douglas zachary peter kyle walter
ethan jeremy keith roger noah gerald carl sean arthur lawrence jesse dylan bryan joe bruce albert gabriel logan alan juan
wayne roy ralph vincent russell elijah louis philip liam oliver lucas mary patricia jennifer linda elizabeth barbara susan
jessica karen nancy lisa betty margaret sandra ashley kimberly emily donna michelle amanda melissa deborah stephanie rebecca
sharon laura cynthia kathleen amy angela anna brenda pamela emma nicole helen samantha katherine christine rachel carolyn
janet catherine maria heather diane ruth julie olivia joyce victoria kelly lauren christina joan evelyn judith megan andrea
hannah jacqueline martha gloria teresa ann kathryn janice jean abigail alice julia judy sophia isabella mia charlotte amelia
ella chloe mike steve dave tom tim jim bob sam ben dan alex chris matt tony andy kate katie jen jenny liz meg tina
sayed syed hamdan maktoum saqr humaid ammar yazan laith qasim hatem haitham ihab emad imad ashraf alaa sherif hossam tamim badr
bandar turki nawaf fawaz nayef alia aliya amira dalia dalal dima hadeel jana lujain malak maysa nisreen noha reema rasha sawsan
shamsa mouza afra akash anand ankit arif ashwin gaurav harish jatin karan kiran krishna kunal manish manoj mohit mukesh naresh
nitin pankaj rajiv rakesh rishi sahil sameer satish shankar sumit tarun umesh vikas vinay vinod vishal yash aarti amrita anita
archana deepa deepika geeta jyoti komal mamta manisha nandini neelam nidhi pallavi payal preeti radha rashmi ritu sangeeta sapna
seema shilpa shweta simran smita sonia sudha tanvi vandana vidya carlos luis miguel jorge pedro manuel francisco antonio
alejandro diego fernando javier ricardo roberto sergio pablo eduardo andres rafael ana carmen lucia sofia isabel elena marta
paula valentina camila gabriela daniela mariana fernanda hans klaus stefan lukas jonas felix maximilian pierre jacques michel
antoine giovanni marco luca matteo alessandro francesco giuseppe marie sophie camille claire giulia chiara francesca kwame kofi
chinedu emeka tunde ngozi amara chioma fatou aminata mamadou abebe tendai thabo sipho nomsa zanele wei ming jing hiroshi kenji
yuki akira takashi satoshi harry charlie oscar leo theo isla ava evie zoe colin graham simon nigel trevor stuart craig gary
neil derek barry clive gordon howard leonard norman raymond stanley gemma tracy denise elaine sheila jake luke owen connor
aiden caleb isaac julian maya larry jerry terry jimmy johnny tommy bobby billy danny kenny eddie freddie ricky vicky becky
debbie maggie annie sally molly wendy mandy cindy lucy stacy ian ivan igor boris vladimir sergei dmitri nikolai andrei alexei
olga natasha svetlana tatiana irina anya yuri aidan declan ciaran niamh siobhan sinead aoife seamus callum ewan fraser angus
hamish rhys gareth bronwen`.split(/\s+/));
// Names that are also everyday words. Capitalised in the middle of a sentence they are names. At the start of one
// they need a sign: a cue, a surname after them or a verb a person does. "Mark the file" and "Will you send it" stay clean.
const AMBIGUOUS = new Set(`mark will bill rob pat sue frank jack don dean chase hunter mason carter parker taylor cooper baker
walker miller fisher turner porter butler cook drew wade chip chuck lance cliff dale glen heath ray gene earl duke sandy penny
ginger hazel ruby amber pearl crystal daisy lily holly ivy jasmine iris violet olive robin jay grant manning browning downing
harding golding fielding wells banks brooks woods parks fields rivers waters winters summers powers bridges miles rich art guy
may april june august summer autumn dawn eve hope faith grace joy charity patience rose sky angel christian jordan chad georgia
black white green brown gray grey long young small little short strong sharp wise noble stone wood hill bell cross field
bush rice price page reed fox wolf bear day moon snow frost winter king queen prince bishop major best love power storm
star`.split(/\s+/));
// These read as an ordinary subject too often ("Hope is not a plan", "May was busy"), so "is" or "was" after them proves nothing.
const AMBIGUOUS_WEAK = new Set(`art guy rich may april june august summer autumn dawn eve hope faith grace joy charity patience rose
sky angel christian jordan chad georgia black white green brown gray grey long young small little short strong sharp wise noble
stone wood hill bell cross field bush rice price page reed fox wolf bear day moon snow frost winter king queen prince
bishop major best love power storm star`.split(/\s+/));
const NAME_TITLES = new Set(`mr mrs ms mx miss mister dr doctor prof professor eng engr sheikh sheikha sir madam lord lady dame
captain capt colonel col lieutenant lt sergeant sgt officer judge justice president senator governor mayor minister ambassador
dean coach nurse reverend rev pastor imam rabbi king queen prince princess emir haji hajji ustadh sri shri`.split(/\s+/));
const NAME_ROLES = new Set(`colleague coworker co-worker teammate employee manager boss supervisor director friend student
client customer patient intern assistant brother sister wife husband son daughter cousin uncle aunt neighbor neighbour
landlord tenant teacher lecturer instructor analyst engineer officer applicant candidate contact mom mum mother dad father
grandmother grandfather grandma grandpa nephew niece partner girlfriend boyfriend fiance fiancee spouse roommate flatmate
housemate classmate buddy mate tutor mentor advisor adviser counselor therapist dentist lawyer attorney accountant driver nanny
receptionist secretary agent broker consultant contractor developer designer recruiter interviewer founder cofounder co-founder
owner chairman principal coordinator representative technician specialist researcher author editor host guest caller kid
child baby twin relative stepfather stepmother brother-in-law sister-in-law mother-in-law father-in-law auntie aunty granny
grandad mommy daddy mama papa`.split(/\s+/));
const NAME_VERBS = new Set(`ask asked asking tell told telling met meet meeting email emailed emailing message messaged
messaging text texted texting thank thanked thanking cc call called calling contact contacted contacting remind reminded
reminding inform informed informing notify notified notifying invite invited inviting phone phoned ping pinged hire hired
fire fired promote promoted introduce introduced interview interviewed congratulate congratulated`.split(/\s+/));
const NAME_PARTICLES = new Set(["al", "el", "bin", "ibn", "bint", "abu", "abd", "van", "von", "de", "del", "da", "di", "la", "le", "der", "den", "dos", "du"]);
// A word said to a person, a word that introduces one, and verbs only a person does. They decide the label, not the catch.
const GREETINGS = new Set(`hi hello hey dear thanks bye goodbye sorry cheers welcome congratulations congrats`.split(/\s+/));
const PERSON_VERBS = new Set(`said says told tells asked asks replied wrote thinks thought wants wanted knows knew feels felt
speaking`.split(/\s+/));
const AUXILIARIES = new Set(`is was has had will would can could should does did isn't wasn't hasn't doesn't didn't won't
can't`.split(/\s+/));
// A capitalised word next to one of these is a place or an organisation, not a person.
const ORG_WORDS = new Set(`university college school hospital clinic street road avenue bridge company department committee
office ministry bank mall airport mosque center centre institute foundation academy tower towers group council authority
team policy award prize stadium park city island boulevard lane highway st rd ave blvd hwy hotel resort restaurant cafe museum
library church cathedral temple station port harbour harbor corporation corp inc ltd llc plc holdings enterprises industries
associates partners solutions technologies systems labs laboratories pharmacy supermarket plaza gardens heights residences
apartments villas compound district village town county province valley beach bay lake river mountain mountains hills forest
desert oasis palace fort castle souk club gym agency bureau society association union federation organization organisation
embassy consulate court municipality airline airlines airways motors insurance exchange fund trust charity nursery
kindergarten campus faculty hall house building square market metro terminal polytechnic zoo theatre theater cinema gallery
arena`.split(/\s+/));
// These make a street name, which is labelled as an address.
const STREET_WORDS = new Set(["street", "road", "avenue", "boulevard", "lane", "highway", "st", "rd", "ave", "blvd", "hwy"]);
// After a name, a lower-case one of these still makes a place: "mohamed bin zayed university". Weaker words such as
// "office" or "team" do not, because "tell Omar office hours changed" is about a person.
const PLACE_WORDS = new Set(`university college school hospital clinic street road avenue boulevard lane highway bridge airport
mosque institute foundation academy tower towers mall stadium hotel museum library church cathedral station`.split(/\s+/));
// Countries, peoples, languages and faiths. They take a capital in ordinary writing and are broader than a private detail.
// A city, a company or a street is narrower, so those are flagged. After "I live in" or "I work at" these are flagged too.
const PLACES = new Set(`uae emirates emirati saudi arabia arabian arab gulf qatar qatari kuwait kuwaiti bahrain bahraini oman
omani yemen yemeni iraq iraqi iran iranian syria syrian lebanon lebanese jordan jordanian palestine palestinian israel israeli
egypt egyptian sudan sudanese libya libyan tunisia tunisian algeria algerian morocco moroccan turkey turkish india indian
pakistan pakistani bangladesh bangladeshi afghanistan afghan nepal nepali china chinese japan japanese korea korean russia
russian ukraine ukrainian germany german france french spain spanish italy italian portugal portuguese netherlands dutch
belgium belgian switzerland swiss austria austrian sweden swedish norway norwegian denmark danish finland finnish poland
polish greece greek ireland irish scotland scottish england english wales welsh britain british uk usa us america american
americas canada canadian mexico mexican brazil brazilian argentina argentinian colombia colombian chile chilean peru peruvian
australia australian zealand indonesia indonesian malaysia malaysian singapore singaporean thailand thai vietnam vietnamese
philippines filipino nigeria nigerian kenya kenyan ethiopia ethiopian ghana ghanaian tanzania uganda somalia somali africa
african asia asian europe european antarctica arctic atlantic pacific mediterranean caribbean latin middle united states
kingdom republic arabic urdu hindi persian farsi bengali punjabi tamil telugu malay mandarin cantonese tagalog pashto kurdish
swahili hebrew muslim islam islamic christian christianity jewish judaism hindu hinduism buddhist buddhism sikh catholic
protestant orthodox sunni shia`.split(/\s+/));
// Well-known products and companies, and the plain words in their names ("Google Drive", "Microsoft Teams").
const BRANDS = new Set(`microsoft google apple amazon meta facebook instagram whatsapp twitter tiktok snapchat youtube linkedin
github gitlab openai anthropic cohere chatgpt claude gemini copilot siri alexa excel word powerpoint outlook teams sharepoint
onedrive onenote slack zoom skype telegram signal discord notion jira confluence trello asana salesforce sap oracle python java
javascript typescript linux windows macos android ios iphone ipad mac macbook chrome edge firefox safari bing netflix spotify
uber paypal visa mastercard bluetooth wifi wi-fi internet web gmail hotmail yahoo icloud dropbox adobe photoshop acrobat figma
canva nano transcribe hushere hushcut webgpu webassembly wasm onnx huggingface nvidia intel amd samsung huawei sony dell lenovo
tesla kokoro whisper hugging face transformers runtime drive docs sheets slides maps meet calendar cloud store pay wallet
photos studio pro plus premium enterprise`.split(/\s+/));
const CALENDAR = new Set(`monday tuesday wednesday thursday friday saturday sunday january february march april may june july
august september october november december mon tue tues wed thu thurs fri feb apr aug sept oct nov dec ramadan eid christmas
easter diwali hanukkah thanksgiving halloween day year eve`.split(/\s+/));
// Compass and size words that open a place name. Alone they are nothing: "New" is flagged in "New York", not in "New Zealand".
const OPENERS = new Set(`new old north south east west northern southern eastern western central upper lower greater great
saint san santa`.split(/\s+/));
// Capital letters that are read out as ordinary vocabulary. Any other run of capitals is treated as a name.
const ACRONYMS = new Set(`hr it ai id ok tv pc cd dvd usb gps atm pin otp sms url api sdk ide ui ux qa qc ci os vm db ip dns http
https ftp ssh ssl tls lan wan vpn iot ar vr nlp asr tts ocr llm gpt rag ml cpu gpu ram rom ssd hdd html css json xml yaml csv sql
pdf ppt png jpg jpeg gif svg mp3 mp4 wav zip exe faq eta asap fyi diy tbd tbc tba rsvp ps aka am pm gmt utc est edt cst pst pdt
bst cet ist gst bc ad ce ceo cfo cto coo cio cmo vp svp evp md gm pa pr hq rd roi kpi okr sla nda rfp rfq sow sop po poc mvp b2b
b2c saas crm erp cms lms kyc aml ipo gdp vat ssn dob irs fbi cia nsa nasa nato un eu uk us usa uae ksa gcc nhs who imf wto opec
bbc cnn espn nba nfl nhl mlb fifa uefa ufc phd mba bsc msc ba bs ma ms jd gpa sat gre gmat ielts toefl cv ooo pto wfh eod eow cob
tldr imo imho btw lol omg idk brb np dm op irl ama iban bic cvv cvc vin pnr mrn tin trn covid hiv aids dna rna mri ct icu er gp
ent bp bmi adhd ocd ptsd lgbt lgbtq dei esg csr gdpr hipaa pci iso ieee ansi rfc ascii utf rgb hd uhd led lcd oled ac dc ev suv
rv atc tsa vip dj mc usd eur gbp aed sar inr pkr qar kwd cad aud jpy cny chf fy ytd mtd yoy qoq cagr ebitda roe eps nav etf apr
apy pos sku upc qr rfid nfc sim esim imei mac aws gcp ibm hp lg bmw kfc ups dhl rtx gtx ii iii iv vi vii viii ix xi
xii`.split(/\s+/));
// Words after a number that make it an amount, a time or a measure rather than an identifier.
const UNIT_WORDS = new Set(`percent percentage dollars dollar bucks cents dirhams dirham euros euro pounds pound riyals riyal
rupees rupee dinars dinar yen yuan aed usd eur gbp sar inr pkr qar kwd million billion thousand hundred k people persons users
customers clients employees students members followers subscribers views downloads visitors participants attendees guests
items units pieces copies records rows columns files pages words characters lines tokens parameters samples steps points votes
likes times am pm a.m p.m o'clock hours hour hrs minutes minute mins seconds second secs milliseconds ms days day weeks week
months month years year yrs km kilometers kilometres miles mile meters metres cm mm feet foot ft inches inch kg kilos kilograms
grams lbs tons tonnes liters litres ml gallons degrees celsius fahrenheit kb mb gb tb bytes bits hz khz mhz watts kw volts mph
kph fps px pixels dpi calories kcal bpm rpm shares`.split(/\s+/));
const CURRENCIES = new Set(["$", "£", "€", "aed", "usd", "eur", "gbp", "sar", "inr", "pkr", "qar", "kwd", "dhs", "dh", "rs", "cad", "aud", "chf"]);
// Digits as they are said. No prototype, so a transcript word such as "constructor" finds nothing here.
const DIGIT_WORDS = { __proto__: null, zero: "0", oh: "0", o: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };
const TENS_WORDS = {
  __proto__: null, ten: "10", eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16", seventeen: "17",
  eighteen: "18", nineteen: "19", twenty: "20", thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90",
};
// Capitalised words that are not private: the lists above, departments, job titles, parts of a document and small words.
const NOT_NAMES = new Set([...ORG_WORDS, ...PLACES, ...BRANDS, ...CALENDAR, ...`i hr it ai id finance legal admin procurement
marketing sales support security compliance audit operations management accounting payroll engineering research development
design communications admissions registry facilities maintenance reception logistics recruitment training strategy planning
innovation analytics human resources data governance information technology student affairs academic quality assurance
customer service public relations god allah inshallah mashallah alhamdulillah bismillah quran bible ok okay yes no
chief executive vice chairperson head registrar provost chancellor treasurer senior junior associate deputy acting general
staff board trustees chapter section appendix table figure step phase option version level grade part page volume module lesson
the this that these those he she we they it you my our his her their your and but or so if when then also please thanks
hello hi dear regards can could should would what which who how why where is are was were do does did have has had
me us him them not sincerely everyone everybody all guys folks there world oh wow yeah yep nope hmm um uh ah well sure right
alright sorry thank welcome congratulations bye goodbye cheers morning afternoon evening night ma'am honor honour majesty
highness excellency earth government parliament congress senate cabinet federal national royal supreme police army navy
military administration constitution commission prime project product program programme account regional global
international local technical success experience people talent culture digital risk internal external corporate business
science software hardware network platform services administrator trainee chair member fellow lead leader bachelor master
doctorate diploma degree computer mathematics physics chemistry biology history geography economics medicine law psychology
literature philosophy education nursing architecture arts math maths good happy merry kind warm many`.split(/\s+/)]);

// Everyday English. A sentence starts with a capital whatever the word is, so a first word is only flagged when it is not
// in this list. Inflected forms are found by commonWord below. Words that are mostly names are deliberately absent.
const COMMON = new Set(`a abandon ability able about above abroad absence absolute absorb abstract abuse academic accept access
accident accommodate accompany accomplish according account accurate accuse achieve acknowledge acquire across act action
active activity actor actress actual adapt add addition additional address adequate adjust administration admire admit adopt
adult advance advantage adventure advertise advice advise adviser advisor affair affect afford afraid after afternoon
afterward afterwards again against age agency agenda agent aggressive ago agree agreement ahead aid aim air aircraft airline
airport alarm album alcohol alert alias alive all allow almost alone along alongside already alright also alter alternative
although altogether always am amazing ambition among amount analysis analyse analyze ancient and anger angle angry animal
anniversary announce annual another answer anticipate anxiety anxious any anybody anymore anyone anything anytime anyway
anyways anywhere apart apartment apologize apology app apparent appeal appear appearance apple application apply appoint
appointment appreciate approach appropriate approval approve approximately architect are area argue argument arise arm army
around arrange arrangement array arrest arrival arrive art article artist as ashamed aside ask asleep aspect assess assessment
asset assign assignment assist assistance assistant associate association assume assumption assure at ate atmosphere attach
attachment attack attempt attend attention attitude attract attractive audience audio audit author authority auto automatic
available average avoid awake award aware awareness away awesome awful awkward baby back background backlog backup backward
bad badly bag bake balance ball ban band bank bar bare barely bargain barrier base basic basis basket bath bathroom battery
battle be beach bear beat beautiful beauty became because become bed bedroom beep beer been before beg began begin beginning
begun behalf behave behavior behaviour behind being belief believe bell belong below belt bench bend beneath benefit bent
beside besides best bet better between beyond bid big bigger biggest bike bill billion bin bird birth birthday bit bite
bitten bitter black blade blame blank blanket bled bleep blew blind block blog blood blow blown blue board boat body boil
bomb bond bone bonus book boom boot border bored boring born borrow boss both bother bottle bottom bought bounce bound
boundary bowl box boy brain brainstorm branch brand brave bread break breakfast breath breathe bred brick bridge brief
briefly bright brilliant bring broad broadcast broke broken brother brought brown browser brush bubble budget bug build
builder building built bullet bunch burden burn burnt burst bury bus business busier busy but butter button buy buyer by bye
cabinet cable cake calculate calendar call calm came camera camp campaign campus can can't cancel cancer candidate cap capable
capacity capital captain caption capture car carbon card care career careful carpet carry cart case cash cast casual cat catch
category caught cause ceiling celebrate cell center central centre century ceremony certain certainly certificate chain chair
chairman challenge champion chance change channel chapter character characteristic charge charity chart chase chat cheap
cheaper cheapest cheat check checklist cheek cheer cheers cheese chef chemical chest chicken chief child childhood children
chip chocolate choice choose chose chosen church cigarette circle circumstance cite citizen city civil claim class classic
classroom clean cleaner clear clearer clearly clerk clever click client climate climb clinic clock close closely closer closest
closet cloth clothes clothing cloud club clue cluster coach coal coast coat code coffee coin cold collapse colleague collect
collection college color colour column combination combine come comedy comfort comfortable command comment commercial
commission commit commitment committee common communicate communication community company compare comparison compete
competition competitive competitor complain complaint complete completely complex complicated component compose composition
comprehensive computer concentrate concept concern concerned concert conclude conclusion concrete condition conduct
conference confidence confident confidential configure confirm conflict confuse confusion congrats congratulations connect
connection conscious consensus consequence conservative consider considerable consideration consist consistent constant
constantly constitute construct construction consult consultant consume consumer contact contain container contemporary
content contest context continue contract contractor contrast contribute contribution control controversial convenient
convention conversation convert convince cook cookie cool cooperation cope copy core corner corporate correct cost cotton
couch could council count counter country county couple courage course court cousin cover coverage coworker crack craft crash
crazy cream create creation creative creature credit crept crew crime criminal crisis criteria critic critical criticism
criticize crop cross crowd crucial cry cultural culture cup curious currency current currently curriculum curtain curve custom
customer cut cute cycle dad daily damage dance danger dangerous dare dark darkness dashboard data database dataset date
daughter day dead deadline deal dealer dealt dear death debate debt debug decade decent decide decision deck declare decline
decorate decrease dedicate deep deeper deepest deeply default defeat defence defend defense deficit define definitely
definition degree delay delete deliberately delicious deliver deliverable delivery demand democracy demonstrate
demonstration deny department depend dependent deploy deposit depression depth describe description desert deserve design
designer desire desk desperate despite destroy destruction detail detailed detect determine develop developer development
device devote dialogue diary did die diet differ difference different differently difficult difficulty dig digital dimension
dinner direct direction directly director dirt dirty disability disable disagree disappear disappoint disaster discipline
discount discover discovery discuss discussion disease dish dismiss disorder display dispute distance distant distinct
distinction distinguish distribute distribution district diverse diversity divide division divorce do doctor document does
dog doing dollar domain domestic dominant dominate donate done door double doubt down download downstairs downtown dozen draft
drag drama dramatic drank draw drawer drawing drawn dream dreamt dress drew drink drive driven driver drop drove drug drunk
dry due dug dull dunno during dust duty each eager ear earlier earliest early earn earth ease easier easiest easily east
eastern easy eat eaten economic economy edge edit edition editor educate education educational effect effective efficiency
efficient effort egg eh eight eighteen eighth eighty either elder elderly eldest elect election electric electricity
electronic element elevator eleven eliminate else elsewhere email embarrass embrace emerge emergency emotion emotional
emphasis emphasize employ employee employer employment empty enable encounter encourage end enemy energy enforce engage
engine engineer engineering enhance enjoy enormous enough ensure enter enterprise entertain entertainment entire entirely
entrance entry envelope environment environmental episode equal equally equipment equivalent er era erm error escape
especially essay essential essentially establish establishment estate estimate etc ethical ethics evaluate evaluation even
evening event eventually ever every everybody everyday everyone everything everytime everywhere evidence evil evolution
evolve exact exactly exam examination examine example exceed excellent except exception exchange excite exciting exclude
excuse execute executive exercise exhibit exhibition exist existence existing exit expand expansion expect expectation
expense expensive experience experiment expert explain explanation explode explore explosion export expose exposure express
expression extend extension extensive extent external extra extraordinary extreme extremely eye fabric face facility fact
factor factory faculty fade fail failure fair fairly faith fall fallen false familiar family famous fan fancy fantastic
fantasy far farm farmer farther fashion fast faster fastest fat fate father fault favor favorite favour favourite fear feature
fed federal fee feed feedback feel feeling feet fell fellow felt female fence festival few fewer fewest fiction field fifteen
fifth fifty fight figure file fill film filter final finally finance financial find finding fine finger finish fire firm first
fish fit fitness five fix flag flame flash flat flavor fled flee flesh flew flight flip float floor flow flower flown fly focus
fold folder folk follow following followup food foot football for force foreign forest forever forget forgive forgot
forgotten form formal format formation former formula forth fortunately fortune forty forum forward found foundation founder
four fourteen fourth frame framework frankly free freedom freelancer freeze frequency frequent frequently fresh friend
friendly friendship from front froze frozen fruit frustrate frustration fuel full fully fun function fund fundamental funding
funeral funnier funny furniture further furthermore future gain galaxy gallery game gang gap garage garden garlic gas gate
gather gave gay gaze gear geese geez gender gene general generally generate generation generous genetic gentle gentleman
gently genuine gesture get ghost giant gift gifted gimme girl girlfriend give given glad glance glass global glove go goal god
goes gold golden golf gone gonna good goodbye goodness goods gosh got gotcha gotta gotten government governor grab grade
gradually graduate grain grand grandfather grandmother grant graph grass grateful grave gray great greater greatest greatly
green greet grew grey grocery ground group grow growing grown growth guarantee guard guess guest guide guideline guilty guitar
gun guy gym habit had hair half hall halves hand handful handle hang happen happier happiest happily happy hard harder hardest
hardly hardware harm has hat hate have having he head headline headphone headquarters heal health healthy hear heard hearing
heart heat heaven heavier heavily heavy heel height held hell hello help helpful hence her here heritage hero hers herself hey
hi hid hidden hide high higher highest highlight highly highway hill him himself hip hire his historian historic historical
history hit hm hmm hold hole holiday holy home homeless homework honest honey honor honour hook hooray hope hopefully horizon
horrible horror horse hospital host hot hotel hour house household housing how however huge huh human humor humour hundred
hung hungry hunt hunter hurry hurt husband hypothesis i ice icon idea ideal identical identify identity if ignore ill illegal
illness illustrate image imagination imagine immediate immediately immigrant immigration impact implement implementation
implication imply import importance important importantly impose impossible impress impression impressive improve
improvement in incentive incident include including income incorporate increase increasingly incredible incredibly indeed
independence independent index indicate indication individual industrial industry inevitable infant infection inference
inflation influence inform informal information ingredient initial initially initiative injury inner innocent innovation
input inquiry inside insight insist inspire install instance instant instead institution institutional instruction
instructor instrument insurance intellectual intelligence intelligent intend intense intensity intention interact
interaction interest interested interesting interestingly interface intern internal international internet interpret
interpretation interrupt interval intervention interview into introduce introduction invasion invest investigate
investigation investigator investment investor invite invoice involve involved involvement iron is island issue it item its
itself jacket jail jam jar jaw jazz jeans jeez jet jewelry job join joint joke journal journalist journey joy judge judgment
juice jump junior jury just justice justify keen keep kept key keyboard kick kickoff kid kill killer kind kinda king kiss kit
kitchen knee knelt knew knife knives knock know knowledge known lab label labor laboratory labour lack ladder lady lake land
landscape lane language lap laptop large largely larger largest last late lately later latest latter laugh launch law lawn
lawsuit lawyer lay layer layout lazy lead leader leadership leading leaf league lean leapt learn learning learnt least
leather leave leaves lecture led left leg legacy legal legend legislation legitimate lemme lemon lend length lent less lesson
let let's letter level liberal library licence license lie life lifestyle lifetime lift light lighter like likely likewise
limit limitation limited line link lip liquid list listen listener lit literally literary literature little live lives
living load loan lobby local locate location lock log logic logical login logout lonely long longer longest look loop loose
lord lose loss lost lot loud louder love lovely lover low lower lowest luck luckily lucky lunch lung luxury machine mad made
magazine magic mail main mainly maintain maintenance major majority make maker makeup male mall man manage management
manager manner manual manufacturer manufacturing many map margin mark market marketing marriage married marry mask mass
massive master match mate material math mathematics matter maximum may maybe mayor me meal mean meaning meaningful meant
meanwhile measure measurement meat mechanism media medical medication medicine medium meet meeting meh member membership
memo memory men mental mention menu mere merely mess message met metal meter method metre mhm mic mice microphone middle
might mild mile milestone military milk million mind mine minimum minister minor minority minute miracle mirror miss missing
mission mistake mix mixture mm mobile mode model moderate modern modest modify module mom moment money monitor month mood
moon moral more moreover morning mortgage most mostly mother motion motivate motivation motor mount mountain mouse mouth
move movement movie much mud multiple mum murder muscle museum music musical musician must mutual my myself mystery myth nah
nail naked name narrative narrow nation national native natural naturally nature near nearby nearly neat necessarily
necessary neck need negative negotiate negotiation neighbor neighborhood neighbour neighbourhood neither nerve nervous
nest net network neutral never nevertheless new newer newest newly news newsletter newspaper next nice nicer nicest night
nine nineteen ninety ninth no nobody nod noise none nonetheless noon nope nor normal normally north northern nose not note
notebook nothing notice notification notion novel now nowhere nuclear number numerous nurse nut object objective obligation
observation observe observer obstacle obtain obvious obviously occasion occasionally occupation occupy occur ocean odd odds
of off offboarding offense offensive offer office officer official offline often oh oil ok okay old older oldest on onboard
onboarding once one ongoing onion online only onto ooh oops open opening operate operating operation operator opinion
opponent opportunity oppose opposite opposition option or orange order ordinary organ organic organisation organise
organization organize orientation origin original originally other others otherwise ouch ought our ours ourselves out
outcome outdoor outline output outside outstanding oven over overall overcome overlook overnight overseas owe own owner pace
pack package page paid pain painful paint painter painting pair pale palm pan panel panic pant paper paragraph pardon parent
park parking part partially participant participate participation particular particularly partly partner partnership party
pass passage passenger passion passport password past paste patch path patience patient pattern pause pay payment peace peak
peer pen penalty pencil pension people pepper per perceive percent percentage perception perfect perfectly perform
performance perhaps period permanent permission permit person personal personality personally personnel perspective
persuade pet phase phenomenon phew philosophy phone photo photograph photographer phrase physical physically physician piano
pick picture pie piece pile pill pilot pin pine pink pipe pitch pizza place placeholder plain plan plane planet planning plant
plastic plate platform play player playlist pleasant please pleasure plenty plot plug plus pocket podcast poem poet poetry
point pole police policy political politically politician politics poll pollution pool poor poorer pop popular population
porch port portion portrait position positive possess possession possibility possible possibly post pot potato potential
potentially pound pour poverty powder power powerful practical practice practise pray prayer precisely predict prefer
preference pregnant preparation prepare prescription presence present presentation preserve president press pressure pretend
pretty prevent previous previously price pride priest primarily primary prime prince princess principal principle print
printer prior priority prison prisoner privacy private privilege prize probably problem procedure proceed process produce
producer product production profession professional professor profile profit program programme programming progress project
promise promote promotion prompt proof proper properly property proportion proposal propose prospect protect protection
protein protest proud prove provide provider province provision psychological psychology pub public publication publicly
publish publisher pull punishment purchase pure purple purpose pursue push put qualify quality quantity quarter queen
question quick quicker quickest quickly quiet quieter quietly quit quite quote race racial radical radio rail rain raise ran
rang range rank rapid rapidly rare rarely rate rather rating ratio raw reach react reaction read reader reading ready real
reality realise realize really reason reasonable reboot recall recap receipt receive recent recently reception recipe
recognise recognition recognize recommend recommendation record recording recover recovery recruit red redact redaction redo
reduce reduction refer reference reflect reflection reform refresh refrigerator refugee refund refuse regard regarding
regardless regime region regional register regular regularly regulate regulation reinforce reject relate relation
relationship relative relatively relax release relevant reliable relief religion religious reload rely remain remaining
remarkable remember remind reminder remote remove rent repair repeat repeatedly replace replacement reply report reporter
represent representation representative reputation request require requirement rescue research researcher reservation
reserve reset resident resign resist resistance resolution resolve resort resource respect respond response responsibility
responsible rest restart restaurant restore restriction result retain retire retirement retrospective return reveal revenue
review revolution reward rhythm rice rich richer rid ride rifle right ring rise risen risk river road roadmap rob rock role roll
romantic roof room root rope rose rough roughly round route router routine row royal rub rule run rung running rural rush sad
sadly safe safer safest safety said sake salad salary sale sales salt same sample sand sang sank sat satellite satisfaction
satisfy sauce save saving saw say scale scan scandal scared scenario scene schedule scheme scholar scholarship school science
scientific scientist scope score scream screen script scroll sea search season seat second secondary secret secretary
section sector secure security see seed seek seem seen segment seize select selection self sell seller selves semester seminar
senate senator send senior sense sensitive sent sentence separate sequence series serious seriously servant serve server
service session set setting settle settlement setup seven seventeen seventh seventy several severe sex sexual shade shadow
shake shaken shall shape share sharp she sheet shelf shell shelter shelves shift shine ship shipping shirt shock shoe shook
shoot shop shopping shore short shorter shortest shortly shot should shoulder shout show shower shrug shut shy sick side sigh
sight sign signal signature significance significant significantly silence silent silly silver similar similarly simple
simpler simplest simply sin since sing singer single sink sir sister sit site situation six sixteen sixth sixty size ski skill
skin skip sky slave sleep slept slice slid slide slight slightly slip slow slower slowest slowly small smaller smallest smart
smarter smartphone smell smile smoke smooth snap snow so soap soccer social society sock soft software soil solar sold soldier
sole solid solution solve some somebody somehow someone something sometime sometimes somewhat somewhere son song soon
sophisticated sorry sort sorta soul sound soup source south southern space spare speak speaker special specialist species
specific specifically sped speech speed spell spelt spend spending spent spin spirit spiritual split spoke spoken spokesman
sport spot spread spreadsheet spring sprint spun square squeeze stability stable staff stage stair stake stakeholder stand
standard standing standup star stare start state statement station statistics status stay steady steal steel step stick still
stir stock stole stolen stomach stone stood stop storage store storm story straight strange stranger strategic strategy
stream street strength strengthen stress stretch strict strike string strip stroke strong stronger strongest strongly struck
structure struggle stuck student studio study stuff stupid style subject submit subscribe subsequent substance substantial
subtitle succeed success successful successfully such sudden suddenly sue suffer sufficient sugar suggest suggestion suicide
suit summary summer summit sun sung sunk super supplier supply support supporter suppose supposed supposedly supreme sure
surely surface surgery surprise surprised surprising surprisingly surround survey survival survive survivor suspect sustain
swam swear sweep sweet swept swim swing swipe switch swum swung symbol symptom sync system tab table tablet tackle tactic tag
tail take taken tale talent talk tall tank tap tape target task taste taught tax taxi tea teach teacher teaching team tear
technical technique technology teen teenager teeth telephone telescope television tell temperature template temporary ten
tend tendency tennis tension tent tenth term terms terrible territory terror test testify testimony testing text than thank
thanks that the theater theatre their theirs them theme themselves then theory therapy there therefore these they thick thin
thing think thinking third thirteen thirty this those though thought thousand threat threaten three threw throat through
throughout throw thrown thus ticket tie tight time timeline tiny tip tire tired tissue title to tobacco today toe together
toggle toilet token told tomato tomorrow tone tongue tonight too took tool tooth top topic toss total totally touch tough tour
tourist tournament toward towards tower town toy trace track tracking trade tradition traditional traffic tragedy trail train
training transcribe transcript transcription transfer transform transformation transition translate translation transport
transportation travel treat treatment treaty tree tremendous trend trial tribe trick trillion trip troop trouble truck true
truly trust truth try tube tunnel turn tv twelfth twelve twentieth twenty twice twin two type typical typically ugh ugly uh
ultimate ultimately um unable uncle under undergo understand understanding understood undo unfortunately uniform uninstall
union unique unit united universal universe university unknown unless unlike unlikely until unusual up update upgrade upload
upon upper upset upstairs urban urge urgent us use used useful user username usual usually utility vacation valley valuable
value variable variation variety various vary vast vegetable vehicle vendor venture version versus very vessel veteran via
victim victory video view viewer village violate violation violence violent virtual virtually virtue virus visible vision
visit visitor visual vital voice volume volunteer vote voter vs vulnerable wage wait wake walk wall wander wanna want war warm
warn warning was wash waste watch water wave way we weak weaker weakest wealth wealthy weapon wear weather web webinar website
wedding week weekend weekly weigh weight weird welcome welfare well went wept were west western wet what whatever wheel when
whenever where whereas wherever whether which whichever while whisper white who whoa whoever whole whom whose why wide widely
wider widespread widest widget wife wifi wild will willing win wind window wine wing winner winter wipe wire wisdom wise wish
with withdraw within without witness wives woke woken woman women won won't wonder wonderful wood wooden word wore work worker
workflow working workshop world worn worried worry worse worst worth would wound wow wrap write writer writing written wrong
wrote y'all yard yay yeah year yell yellow yep yes yesterday yet yield yikes you young younger youngest your yours yourself
yourselves youth yup zero zone zoom autumn co non pre re anti semi multi sub inter post mid un ray shirt
abbreviation absent abundant academy accelerate accent acceptance accessible accessory accordance accordingly accounting
accuracy acid acquisition acre activate activist adjacent administer administrative administrator admission adolescent
advanced adverse advertisement advertising advocate aesthetic affection affordable aftermath aggression agricultural
agriculture aide airplane aisle albeit alien align alike allege alliance allocate allowance ally alphabet altar aluminum
amateur amazed ambassador ambiguous ambitious ambulance amend amid ample analogy analyst anchor ankle annoy anonymous antenna
apparatus applaud appliance applicable applicant apprentice approximate apron arbitrary arch architecture archive arena
arithmetic armed armor arrow artifact artificial artistic ash assault assemble assembly assert assurance athlete athletic
atom attain attendance attorney attribute auction auditor authentic authorize automobile autonomy aviation await axis
bachelor backbone backyard bacon bacteria badge bail bait bakery balcony ballot bamboo banana bandwidth bankrupt banner barn
barrel basement basin batch beam bean beard beast bee beef beforehand belly beloved beneficial berry bias bicycle billing
binary biography biological biology bizarre blast bleed blend bless blink bloom blur boast bold bolt booking booklet boost
booth bow bracket brake brass breach breakdown breakthrough breast breed breeze bribe bride briefing broker bronze broom
browse bruise brutal bucket buddy buffer bulb bulk bull bump bundle bureau bureaucracy burial butterfly bypass cabin cafe cage
calcium calf camel canal candle candy cannot canvas capability capitalism captive cardboard caregiver cargo carpenter
carriage carrot cartoon carve cascade casino castle casualty catalog catalogue catastrophe cater cattle caution cautious cave
cease celebrity cement cemetery census ceramic cereal certainty chalk chamber championship chaos chapel characterize charm
charter cheerful chemistry cherry chess chew chill chin chore chronic chunk circuit circular citizenship civic civilian
clarify clarity clash classical classify clause clay cleanup clearance clinical clip closure clown clumsy coalition coastal
cocktail coconut cognitive coherent coincidence collaborate collar collective collector colonial colony colorful columnist
combat comedian comic commander commence commentary commerce commissioner commodity companion comparable compassion
compatible compel compensate competence competent compile complement complexity compliance comply compound comprehend
compress comprise compromise compute conceal concede conceive concise condemn conditional confess configuration confine
confront congregation congress conscience consciousness consecutive consent consistency console consolidate conspiracy
constituent constitutional constraint contemplate contend continent continental continually continuity continuous
contradiction contrary contributor controller controversy convenience conventional convey cooking cooperate cooperative
coordinate coordinator copper copyright cord corn corporation correlation correspond correspondence correspondent corridor
corrupt cosmetic costly costume cottage counsel counseling counselor countless countryside coup courtesy courtroom crawl
creativity credibility credential creek crisp criterion critique crown crude cruel cruise crush crystal cube cue cuisine
cultivate cupboard curb cure curiosity curl cursor cushion customize cylinder dairy dam damp dancer darling dash deadly
dealing debris debut decay deceive decisive decree deed deem defect defendant defensive deficiency definite delegate
deliberate delicate delight delighted demographic demon denial dense density dental dentist deployment depict deprive
deputy derive descend descent desirable desktop despair dessert destiny destructive detective deteriorate developmental
devil devise diabetes diagnose diagnosis diagram dialect diameter diamond dictate dictionary differential differentiate
digest dignity dilemma diminish dining diploma diplomat diplomatic directory disabled disadvantage disagreement
disappointed discard discharge disclaimer disclose disclosure discourage discourse dislike disposal dispose disrupt dissolve
distinctive distract distress distributor disturb disturbing divine dock doctrine documentary doll dolphin dome donor
doorway dose dot dragon drain dread drift drill drone drought drown drum duck dump duo durable dusk dwell dynamic dynamics
eagle earnings earthquake echo eclipse ecological ecology economics economist ecosystem edible editorial educator ego
elaborate elbow electoral electrical electron elegant elementary elephant elevate eligible elite embark embarrassed
embarrassing embassy embed empathy emperor empire empirical empower encouraging endless endorse endure enforcement
engagement enjoyable enlarge enroll ensemble enthusiasm enthusiastic entitle entity entrepreneur envision epidemic equality
equip equity erase errand erupt escalate essence estimated eternal ethnic evacuate evident evolutionary exaggerate
exceptional excess excessive exclusive exclusively exhaust exhausted exotic expertise explicit explicitly exploit explosive
extract eyebrow fabulous facilitate fairness fairy fame fare fascinating fatal fatigue faucet feasible feast feather
feminine fertile fiber fierce filing fingerprint firefighter fireplace firmly fiscal fisherman fixture flaw fleet
flexibility flexible fling flock flood flour flourish fluent fluid flush foam fog foil fond footage forbid forecast forehead
foremost forge fork formerly formulate fort fortunate fossil fountain fracture fragile fragment franchise fraud freely
freight freshman fridge fright frog frontier frown fruitful frustrated frying fulfill functional fundraising fur furious
fuss gallon gamble garbage garment gasoline gathering gauge gel gem generic genius genre genuinely geography geometry germ
gigantic glare glimpse globe glorious glory glow glue goat goodwill gorgeous gospel gossip govern governance gown graceful
gradual grammar grandchild grandparent grape graphic grasp gratitude gravity graze greed greenhouse greeting grid grief grill
grin grind grip gross guardian guidance guilt gulf gut gutter habitat halfway hallway halt hammer handbook handicap handling
handsome handy harassment harbor hardship harmful harmony harsh harvest hash hassle hatch haul haunt hay hazard headache
headset healing heap heartbeat heater hedge heir helicopter helmet herb herd hereby herein heroic hesitate hidden hierarchy
hike hint hobby hockey holder hollow homeland honesty honeymoon hood hop hopeful hopeless horizontal hormone horn
hospitality hostage hostile hourly housewife hover hug humanity humble humid humidity humiliate hunger hurricane hut hybrid
hydrogen hygiene ideology idiot idle ignorance ignorant illusion imagery immense immune imperial implicit impulse inability
inadequate inappropriate inch incidence inclusive incorrect incur indicator indigenous indirect indoor induce indulge
inequality infamous infect inflict informative infrastructure inhabitant inherent inherit inhibit inject injure injustice
ink inn innocence innovative insect insert insider inspector installation instinct institute instruct instrumental
insufficient insult intact intake integral integrate integrity intensive intent interactive interfere interference interior
intermediate interpreter intersection intimate intriguing invade invalid invaluable inventory invisible invitation irony
irregular irrelevant isolate itinerary ivory jealous jelly jewel journalism joyful judicial jungle jurisdiction juror
juvenile kidney kindergarten kingdom kitten kneel knot labeled lamp landing landlord landmark lantern laser latitude
laughter laundry lava lawmaker layoff leaflet leak lease legislative legislator legislature leisure lens lesser lethal
liability liable liberty librarian lid lifelong lighting lightning likelihood limb limp linear linger linguistic lion
listing literacy liver livestock loaf locally lodge logo longtime loom loyal loyalty lumber lump lyric magnet magnetic
magnificent magnitude maid mainland mainstream mammal mandate mandatory manifest manipulate mankind mansion manuscript
maple marble marine marker marketplace marsh martial marvelous masculine massage maternal mathematical mattress mature
maturity meadow meantime mechanic mechanical medal mediate medieval melody melt memorial memorize mentor merchant mercy
merge merit messenger metaphor metric metropolitan microwave midnight midst migrate mileage militant mill miner mineral
miniature minimal minimize mining ministry miserable misery misleading missile missionary mist mistaken mob mobility mock
moist moisture mold molecule momentum monetary monk monkey mono monopoly monster monthly monument morale morality mortality
mosque mosquito motive mound mourn mug multiply municipal mushroom mustard mute mutter mysterious nap narrator nasty
nationwide navigate navy necessity needle neglect neighboring nephew newborn nickel nickname niece nightmare noble nominate
nominee nonprofit noodle norm notable notably notify notorious nourish novelist nowadays nuisance numb nursery nursing
nutrient oak oath obesity obey oblige obscure obsess occasional occupational occurrence offender offering offset offspring
onset opera opt optical optimal optimism optimistic oral orbit orchestra ordeal organism orient ornament orphan outbreak
outdoors outer outfit outing outlet outlook outrage outsider oval overhead overlap oversee overtime overturn overview
overwhelm overwhelming ownership oxygen pad padding paddle palace pancake pants parade paradise paradox parallel parameter
parental parish parliament partial particle passionate passive pasta pastor pasture patent pathway patrol patron pave paw
payroll pea peanut peasant pedal pedestrian peel peripheral persist persistent pest petition petty pharmacy phenomenal
philosopher philosophical photography physics pickup pier pig pigeon pilgrim pillar pillow pinch pioneer pirate pistol pit
pity placement plague plaintiff plaster playback plea plead pledge plow plumber plunge pneumonia poke polar polite pond pony
pork portable portfolio pose postpone posture potent pottery poultry practitioner prairie praise preach precaution precede
precedent precious precise predator predecessor predictable predominantly pregnancy prejudice preliminary premise premium
prescribe presently presidency presidential prestige presumably presume prevail prevalent prey pricing primitive printing
privately probe proceeding proceeds processing processor proclaim productive productivity proficiency profound prohibit
prolong prominent promising promptly prone pronounce propaganda prophet prosecute prosecutor prospective prosper prosperity
protective protocol prototype provincial provoke psychiatric psychologist publicity pudding pulse pump punch punish pupil
puppet puppy purely purity purse puzzle pyramid quantum quarrel quarterly quest questionnaire queue quota rabbit racism
rack radar raid railroad railway rainbow rally ranch random rat rational rattle razor readily realistic realm rear reasoning
reassure rebel rebuild receiver recipient reckon reconcile recorder recreation recruitment rectangle recycle referee
referendum refine refuge refusal regain regulator regulatory rehearsal reign relevance reliability reluctant remainder
remark remedy removal render renew renowned rental repay replicate reportedly repository reproduce republic resemble
reservoir residence residential residue resistant respective respectively restrain restraint resume retail retailer retreat
retrieve reunion revenge reverse reviewer revise revival revive rhetoric rib ribbon ridge ridiculous rigid rim riot rip ripe
ritual rival robbery robot robust rocket rod romance rookie rot rotate routinely rubber rubbish rug ruin ruler rumor sack
sacred sacrifice saddle sail sailor saint salmon salon sandwich sanctuary satisfactory sausage scar scarce scare scatter
scenery scent scissors scoop scout scramble scrap scratch screening screw scrutiny sculpture seafood seal seasonal secondly
secular seemingly seldom selective sender sensible sensitivity sensor sentiment sergeant serial sermon setback settler
severely sewer shack shallow shame shaped shareholder shark shatter shave shed sheep sheer sheriff shield shiny shipment
shiver shortage shortcut shove shrimp shrink shuttle sibling sidewalk siege signify silk simulate simultaneously sincere
sketch skeptical skilled skirt skull slam slap slash slavery sleeve slender slogan slope slot slum smash sneak sniff soak soar
sober socially socket soda sofa softly solely solidarity solo soothe sore sorrow sovereign sovereignty spacecraft spade span
spark sparkle specialty specify specimen spectacle spectacular spectator spectrum speculate sphere spice spider spill spine
spite splash spoil sponsor spontaneous spoon spouse spray squad stab stack stadium staircase stall stamp stance staple startup
starve statistical statue statute steak steam steep steer stem stereotype sticky stiff stimulate stimulus sting stitch stool
stove strain strand strap straw strawberry streak strictly stride strive stroll stubborn stumble stun submarine subscription
subsidy substitute subtle suburb suburban successor suck sufficiently suite sunlight sunny sunrise sunset sunshine superb
superior supermarket supervise supplement suppress surgeon surplus surrender surveillance suspend suspicion suspicious
sustainable swallow swamp swap sway sweat sweater swell swift sword syllable symbolic sympathetic sympathy symphony syndrome
syntax synthesis synthetic syrup systematic tablespoon tailor takeover tan tangible tariff taxpayer teammate teaspoon
technician technological tedious teenage temper temple temporarily tempt tenant tender terminal terminate terrain terrific
terrify terrorism terrorist testament tester textbook texture thankful theatrical theft theoretical therapist thereby
thereof thermal thesis thief thigh thirst thorough thoroughly thoughtful thread threshold thrill thrive thumb thunder tick
tide tidy tile tilt timber timing tin toddler tolerance tolerate toll ton torch tornado torture tow towel toxic trademark
trader tragic trailer trait transaction transit transmission transmit transparency transparent trap trash trauma traveler
tray treasure treasury tremble trench tribal tribunal tribute trigger trim triumph trivial trophy tropical troubled trousers
trumpet trunk trustee tuck tuition tumble tumor tune turtle tutor twist tyranny umbrella unanimous uncertain uncertainty
uncomfortable unconscious uncover undergraduate underlying undermine underneath undertake underwear unemployed
unemployment uneven unexpected unfair unfold unhappy unify unite unity unprecedented unveil upcoming uphold upright upward
urgency usage useless utilize utterly vaccine vacuum vague valid validate validity vanish variance vector vegetarian vein
velocity velvet venue verbal verdict verify verse vertical vibrant vice vicious viewpoint vigorous villain vine vinegar
vintage violin vitamin vivid vocabulary vocal volcano voluntary vow voyage wagon waist waiter wallet walnut ward wardrobe
warehouse warmth warrant warranty warrior wary waterfall waveform weave weed weekday weep whale wheat wheelchair whip whistle
wholesale wicked widow width wilderness wildlife willingness wink wit witch withdrawal wizard workforce workout workplace
worldwide worm worship wrist yacht yarn yawn yearly yeast yoga yogurt zip zoo ping tweet revert rollback refactor rebase fetch
clone lint parse cache throttle crop resize unmute rewind replay shuffle unfollow unsubscribe bookmark fax retry kudos bravo
dude sweetie gentlemen repo demo wiki portal`.split(/\s+/));
// Endings that make an ordinary word whatever its stem, so the list above need not hold every abstract noun.
const COMMON_ENDING = /(?:tion|sion|ness|ful|less|able|ible|ology|ously|ively|ically|ization|isation|ized|ised|izing|ising|ments?)s?$/;
const commonCache = new Map();
// True for a word in COMMON or an inflection of one: "Meetings", "Honestly", "Stopped", "Don't".
// "-er" is not stripped, because Walker, Baker and Fuller are surnames. The usual comparatives are in the list itself.
export function commonWord(key) {
  let known = commonCache.get(key);
  if (known !== undefined) return known;
  const has = (stem) => stem.length > 1 && (COMMON.has(stem) || NUMBER_WORDS.has(stem));
  const word = key.replace(/’/g, "'");
  const plain = word.replace(/n't$/, "").replace(/'(?:s|re|ve|ll|d|m)$/, "");
  const stems = [word, plain];
  const cut = (ending, ...puts) => {
    if (!plain.endsWith(ending)) return;
    const stem = plain.slice(0, -ending.length);
    for (const put of puts) stems.push(stem + put);
    // "stopped" and "running" double the last letter of the stem.
    if (/(.)\1$/.test(stem)) stems.push(stem.slice(0, -1));
  };
  cut("ies", "y"); cut("es", ""); cut("s", ""); cut("ied", "y"); cut("ed", "", "e"); cut("ing", "", "e");
  cut("ily", "y"); cut("ally", "", "al"); cut("ly", "", "le");
  known = word.length < 2 || stems.some((stem) => has(stem) || (stem.length > 7 && COMMON_ENDING.test(stem)))
    || (word.includes("-") && word.split("-").every((part) => part.length < 2 || has(part) || commonWord(part)));
  if (commonCache.size < 50000) commonCache.set(key, known);
  return known;
}

// English swear words to bleep. Words with an everyday meaning (hell, bloody, cock) are left out.
const PROFANITY = new Set(`fuck fucks fucked fucking fucker fuckers motherfucker motherfucking shit shits shitty shitting
bullshit horseshit crap crappy bullcrap damn damned dammit goddamn goddamned bitch bitches bitching bastard bastards
ass asses asshole assholes arse arsehole arseholes jackass dumbass piss pissed pissing dick dicks dickhead prick pricks
bollocks wanker wankers twat twats cunt cunts slut sluts whore whores douche douchebag wtf`.split(/\s+/));

const bare = (word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/['’]s$/, "");
const endsClause = (word) => /[.,!?;:،؛؟]["')\]]*$/.test(word);

// What follows "my password is" when it is a remark about the password and not the password itself.
const PASSWORD_REMARKS = new Set(`not wrong incorrect correct invalid valid too very required expired the a an in on at for to
still now also always never being going something same different long short weak strong secure set reset changed saved stored
written case hidden empty blank missing unknown private safe fine ok okay working needed what that this it your my his her their
our one all like just only probably really so because and but or with from of if when which where who why how about as by`.split(/\s+/));

// Numbers nobody announced. Five or more digits identify something whatever it is: a phone in any grouping, a card,
// an order. Digits spoken as words count the same from four words up. Years, amounts, times, measures and counting are
// left alone. Returns [startIndex, endIndex, label].
function findNumbers(words) {
  const count = words.length;
  const key = words.map(({ word }) => bare(word).toLowerCase());
  const strip = (word) => normalizeDigits(word).replace(/^["'“‘\[]+/, "").replace(/[.,;:!?،؛؟"'”’\]]+$/, "").replace(/^([^(]*)\)$/, "$1");
  const joins = (i) => i + 1 < count && samePassage(words, i, i + 1) && !/[.!?;:؛؟]["')\]]*$/.test(words[i].word);
  const found = [];

  // One written or spoken piece of a number, with the digits it stands for and the words it took.
  const piece = (i) => {
    if (i >= count) return null;
    const token = strip(words[i].word);
    if (/^\+?\(?\d[\d()./–-]*$/.test(token)) return { digits: token.replace(/\D/g, ""), token, span: 1, spoken: 0 };
    const lowered = token.toLowerCase();
    // "double four" is 44.
    if ((lowered === "double" || lowered === "triple") && joins(i)) {
      const next = strip(words[i + 1].word).toLowerCase();
      const digit = DIGIT_WORDS[next] ?? (/^\d$/.test(next) ? next : "");
      return digit ? { digits: digit.repeat(lowered === "double" ? 2 : 3), span: 2, spoken: 2 } : null;
    }
    let digits = "";
    const parts = lowered.split("-");
    for (let p = 0; p < parts.length; p++) {
      const part = parts[p];
      if (DIGIT_WORDS[part]) digits += DIGIT_WORDS[part];
      // "twenty-three" is 23, "twenty" alone is 20.
      else if (TENS_WORDS[part]) digits += part.endsWith("ty") && DIGIT_WORDS[parts[p + 1]] > 0 ? TENS_WORDS[part][0] + DIGIT_WORDS[parts[++p]] : TENS_WORDS[part];
      else return null;
    }
    if (parts.length === 1 && lowered.endsWith("ty") && joins(i)) {
      const next = strip(words[i + 1].word).toLowerCase();
      if (DIGIT_WORDS[next] > 0) return { digits: digits[0] + DIGIT_WORDS[next], span: 2, spoken: 2 };
    }
    return { digits, span: 1, spoken: parts.length };
  };
  const yearly = (digits) => /^(?:19|20)\d{2}$/.test(digits);
  const luhn = (digits) => [...digits].reverse().reduce((sum, digit, at) => sum + (at % 2 ? (digit * 2 > 9 ? digit * 2 - 9 : digit * 2) : +digit), 0) % 10 === 0;
  const labelFor = (digits, international) => {
    if (international || /^(?:00\d{9,13}|0\d{9,10}|1?[2-9]\d{2}[2-9]\d{6})$/.test(digits)) return "Phone number";
    return digits.length >= 13 && digits.length <= 19 && luhn(digits) ? "Account number" : "Number";
  };

  // Plates and references said in groups of capitals and digits: "ABC 1234", "KA 01 AB 1234", "A 12345".
  for (let i = 0; i < count; i++) {
    let end = i - 1, letters = 0, digits = 0, dated = false;
    while (end - i < 3 && end + 1 < count && (end < i || joins(end))) {
      const token = bare(words[end + 1].word);
      if (!/^[A-Z0-9]{1,5}$/.test(token)) break;
      const lettered = /^[A-Z]+$/.test(token), name = token.toLowerCase();
      // "5 PM", "USD 2500" and "ISO 9001" are not references, and "I" and "A" are words.
      if (lettered && (token === "I" || token === "A" || ACRONYMS.has(name) || UNIT_WORDS.has(name) || CURRENCIES.has(name) || (token.length > 1 && commonWord(name)))) break;
      letters += token.replace(/\d/g, "").length;
      digits += token.replace(/\D/g, "").length;
      dated ||= yearly(token);
      end++;
    }
    if (end > i && letters && digits >= 3 && letters + digits <= 10 && !(dated && end === i + 1)) {
      found.push([i, end, "ID number"]);
      i = end;
    }
  }

  // Runs of digits and digit words. A comma may sit between short groups, as in "050, 123, 4567".
  for (let i = 0; i < count; i++) {
    let item = piece(i);
    if (!item) continue;
    const items = [];
    // Digits said since the last comma, and the longest such group.
    let at = i, commas = false, group = 0, longest = 0;
    while (item && items.length < 30) {
      items.push({ ...item, at });
      longest = Math.max(longest, group += item.digits.length);
      const last = at + item.span - 1;
      at = last + 1;
      if (!joins(last)) break;
      item = piece(at);
      if (item && /[,،]["')\]]*$/.test(words[last].word)) {
        if (group > 4 || item.digits.length > 4) break;
        commas = true;
        group = 0;
      }
    }
    i = at - 1;
    const after = (entry) => entry.at + entry.span;
    // An amount or a measure at either end is not part of an identifier: "AED 125000", "100000 people", "2024 12 people".
    const next = after(items.at(-1));
    if (next < count && joins(next - 1) && (UNIT_WORDS.has(key[next]) || words[next].word.startsWith("%"))) items.pop();
    const lead = items[0]?.at - 1;
    if (lead >= 0 && (CURRENCIES.has(key[lead]) || CURRENCIES.has(words[lead].word))) items.shift();
    if (!items.length || ["version", "build", "release", "firmware"].includes(key[items[0].at - 1])) continue;
    const tail = items.at(-1);
    const digits = items.map((entry) => entry.digits).join("");
    const spoken = items.reduce((sum, entry) => sum + entry.spoken, 0);
    const written = items.filter((entry) => !entry.spoken);
    if (items.every((entry) => yearly(entry.digits))) continue;
    // "June 5 2024" is a date, "3.14159" a decimal, "2023-2024" a span of years and "100-200" a range.
    if (yearly(tail.digits) && items.length <= 2 && CALENDAR.has(key[items[0].at - 1])) continue;
    if (items.length === 1 && written.length && ((/^\d+\.\d+$/.test(items[0].token) && digits.length < 9)
      || /^(?:(?:19|20)\d{2}[-–/](?:(?:19|20)\d{2}|\d{2})|\d{1,3}[-–]\d{1,3})$/.test(items[0].token))) continue;
    // Counting up or down, "one two three four" or "ten nine eight", is a microphone test.
    const values = items.map((entry) => +entry.digits);
    if (items.length >= 3 && values.every((value, at) => value < 11 && (!at || value - values[at - 1] === values[1] - values[0]))
      && Math.abs(values[1] - values[0]) === 1) continue;
    // "100, 200, 300" is a list of amounts. A phone or a card written in groups has one of four digits or more.
    if (commas && longest < (spoken ? 3 : 4)) continue;
    if (written.length ? digits.length < 5 : spoken < 4 || digits.length < 4) continue;
    const plus = key[items[0].at - 1] === "plus" && joins(items[0].at - 1);
    found.push([items[0].at - (plus ? 1 : 0), after(tail) - 1, labelFor(digits, plus || items[0].token?.startsWith("+"))]);
  }

  for (let i = 0; i < count; i++) {
    const token = strip(words[i].word);
    // One token mixing capitals and digits, such as a passport number or a booking reference: "N1234567", "X7K9Q2".
    if (/^[A-Z0-9][A-Z0-9-]+$/.test(token) && /[A-Z]/.test(token) && /\d/.test(token)) {
      const digits = token.replace(/\D/g, "").length, letters = token.replace(/[^A-Z]/g, "").length;
      // "SHA256" and "COVID-19" are vocabulary, and "1000MB" or "2000W" is a measure.
      const unit = /^\d+([A-Z]{1,3})$/.exec(token)?.[1].toLowerCase();
      const technical = /^(?:SHA|AES|COVID|ES|UTF|RTX|GTX|ISO|HTML|CSS|MP|H)-?\d+$/.test(token) || UNIT_WORDS.has(unit) || /^[kmbwvpsx]$/.test(unit);
      if (!technical && (digits >= 4 || (digits >= 2 && letters >= 2 && digits + letters >= 6))) found.push([i, i, "ID number"]);
      continue;
    }
    // A word spelled out, "Z-O-R-V-A-N-E" or "Z O R V A N E", is almost always a name or a reference.
    let end = i, spelled = "";
    if (/^(?:[A-Z0-9][-.]){2,}[A-Z0-9]$/.test(token)) spelled = token.replace(/[-.]/g, "");
    else {
      while (end < count && end - i < 40 && /^[A-Z0-9]$/.test(strip(words[end].word)) && (end === i || samePassage(words, end - 1, end))) spelled += strip(words[end++].word);
      end = Math.max(i, end - 1);
    }
    const letters = spelled.replace(/\d/g, "").length, name = spelled.toLowerCase();
    if ((letters >= 3 || (letters && spelled.length >= 5)) && !ACRONYMS.has(name) && !NOT_NAMES.has(name) && !commonWord(name)) {
      found.push([i, end, letters < spelled.length ? "ID number" : GIVEN.has(name) ? "Name" : "Other name"]);
    }
    i = end;
  }
  return found;
}

// Titles written with a full stop, and other short forms. The stop after them does not end the sentence.
const ABBREVIATIONS = new Set(`mr mrs ms mx dr prof eng engr capt col lt sgt rev st mt jr sr vs`.split(/\s+/));
// Lower-case words that can only be a title, so the word after them is a name even without a capital: "dr zorvane".
const PLAIN_TITLES = new Set(["mr", "mrs", "ms", "mx", "mister", "dr", "prof", "sheikh", "sheikha"]);
// Particles that are not English words, so a lower-case one in front of a name belongs to it: "al Mansoori", "de Souza".
const LEADING_PARTICLES = new Set(["al", "el", "ibn", "bint", "abu", "abd", "von", "de", "del", "da", "di"]);
const DETERMINERS = new Set(`the this that a an my our your his her their every each which what no one any some and or on in
to at from of for`.split(/\s+/));
const POSSESSIVES = new Set(["my", "our", "your", "his", "her", "their"]);
// People one is close to. After "my friend" a lower-case word can be a name even in a cased transcript.
const KIN = new Set(`friend colleague coworker co-worker boss manager supervisor brother sister wife husband son daughter cousin
uncle aunt mom mum dad mother father neighbor neighbour teacher roommate flatmate partner girlfriend boyfriend mentor buddy
nephew niece fiance fiancee`.split(/\s+/));
// Said before a place or an employer. After these even a country or a well-known company is a private detail.
const AFFILIATION = new RegExp("(?:^| )(?:(?:work|works|worked|working|study|studies|studied|studying|teach|teaches|taught|teaching"
  + "|intern|interned|employed|enrolled) (?:at|for|with)|(?:live|lives|lived|living|based|born|raised|stay|stays|stayed|staying"
  + "|reside|resides|residing|located) (?:in|at|near)|(?:moved|moving|relocated|relocating) to|grew up in"
  + "|(?:i'm|am|we're|they're|come|comes|came|originally|he|she|(?:he|she) is|(?:we|they) are) from)(?: the)?$");

// Returns [startIndex, endIndex, label] word ranges that are names.
// "Name" is a person. "Other name" is a capitalised word with no sign that it is a person: usually a place, an
// organisation, a product or a surname said on its own. "Address" is a street name.
// The transcript is cased, so a capital letter in the middle of a sentence is the main evidence. Listed given names
// and cues such as "my colleague", "Dr." or "ask" add to it and decide between the labels.
function findNames(words) {
  const count = words.length;
  const key = [], cap = [], caps = [], first = [];
  // Words seen in lower case. A capitalised copy at the start of a sentence is then an ordinary word.
  const lower = new Set();
  let cased = false, shouted = 0;
  for (const { word } of words) {
    const core = bare(word);
    const name = core.toLowerCase().replace(/’/g, "'");
    key.push(name);
    // Capitalised, more than one letter and not an acronym such as HR or ID. "al-Mansoori" counts too.
    const capital = /^\p{Lu}[\p{L}’'-]*\p{Ll}[\p{L}’'-]*$/u.test(core) || /^(?:al|el|bin|ibn|abu|abd|de|van|von)-\p{Lu}\p{L}+$/u.test(core);
    const capitals = /^\p{Lu}{2,10}$/u.test(core);
    cap.push(capital);
    caps.push(capitals);
    if (capitals) shouted++;
    if ((capital || capitals) && !name.startsWith("i'")) cased = true;
    if (/^\p{Ll}[\p{Ll}'-]*$/u.test(name) && name === core.replace(/’/g, "'")) lower.add(name);
  }
  // "Dr.", "St." and the initial in "J. Smith" end in a full stop that does not end the sentence.
  const initial = (i) => i >= 0 && i < count && /^(?![IA]\.?$)\p{Lu}\.?$/u.test(words[i].word);
  const soft = (i) => /\.$/.test(words[i].word) && (ABBREVIATIONS.has(key[i]) || initial(i));
  const stops = (i) => (/[.!?:…؟]["'”’)\]]*$/.test(words[i].word) || /[—–]$/.test(words[i].word)) && !soft(i);
  const breaks = (i) => /[.!?;:؛؟]["')\]]*$/.test(words[i].word) && !soft(i);
  for (let i = 0; i < count; i++) {
    // A long pause, a full stop, a colon or an opening quote all start a new sentence, where a capital proves nothing.
    first.push(i === 0 || !samePassage(words, i - 1, i) || stops(i - 1) || /^["“‘'(\[]/.test(words[i].word));
  }
  const link = (i) => i >= 0 && i + 1 < count && samePassage(words, i, i + 1) && (!endsClause(words[i].word) || soft(i));
  const plain = (name) => NOT_NAMES.has(name) || NAME_TITLES.has(name) || NAME_ROLES.has(name);
  // Plurals count ("Americans", "Managers", "Pages"), except of place words: Banks, Parks and Rivers are surnames.
  const known = (i) => plain(key[i]) || key[i].startsWith("i'")
    || (key[i].endsWith("s") && plain(key[i].slice(0, -1)) && !ORG_WORDS.has(key[i].slice(0, -1)));
  // A capitalised word that can be part of a name wherever it stands.
  const chain = (i) => i < count && cap[i] && !known(i) && !PROFANITY.has(key[i]);
  // Capitals that are not everyday vocabulary, such as a company's initials. Ignored when the whole text is in capitals.
  const acronym = (i) => i < count && caps[i] && shouted * 3 < count + 3 && !ACRONYMS.has(key[i]) && !known(i)
    && !commonWord(key[i]) && !PROFANITY.has(key[i]) && !GIVEN.has(key[i]);
  const solid = (i) => (chain(i) && !OPENERS.has(key[i])) || acronym(i);
  const orgCap = (i) => i < count && cap[i] && ORG_WORDS.has(key[i]);
  const opener = (i) => i < count && cap[i] && OPENERS.has(key[i]) && link(i) && (solid(i + 1) || orgCap(i + 1));
  const famous = (i) => i < count && (cap[i] || caps[i]) && (PLACES.has(key[i]) || BRANDS.has(key[i]));
  // An everyday word with its capital because of what follows it: a numbered thing ("Gate B12", "Plan B", "Bill 23")
  // or a holiday ("Black Friday", "Labor Day").
  const labelled = (i) => commonWord(key[i]) && link(i) && (/^(?:\d+[A-Za-z]?|[A-Z]\d*)$/.test(bare(words[i + 1].word))
    || (cap[i + 1] && CALENDAR.has(key[i + 1]) && (!AMBIGUOUS.has(key[i]) || AMBIGUOUS_WEAK.has(key[i]))));
  // A word that is a name by its form alone.
  const proper = (i) => {
    if (acronym(i) || opener(i)) return true;
    if (!chain(i) || OPENERS.has(key[i]) || labelled(i)) return false;
    return !first[i] || (!commonWord(key[i]) && !lower.has(key[i]));
  };
  const spans = [];
  let free = 0;
  for (let i = 0; i < count; i++) {
    const name = key[i];
    const before = i > 0 && samePassage(words, i - 1, i) ? key[i - 1] : "";
    const direct = i > 0 && !endsClause(words[i - 1].word);
    const afterRole = (NAME_ROLES.has(before) || NAME_ROLES.has(before.replace(/s$/, ""))) && !breaks(i - 1);
    const named = (before === "named" || before === "called") && direct && NAME_ROLES.has(key[i - 2]);
    const afterTitle = NAME_TITLES.has(before);
    const afterVerb = NAME_VERBS.has(before) && direct;
    const greeted = GREETINGS.has(before) && !breaks(i - 1);
    const introduced = direct && (before === "i'm" || /^(?:it|that)['’]s$/i.test(words[i - 1].word)
      || (before === "am" && key[i - 2] === "i") || (before === "is" && (key[i - 2] === "this" || key[i - 2] === "name")));
    // "from Daniel Reyes", "by Zorvane Maltek" and "with Ivan and Aidan": two names together are people.
    const paired = direct && link(i) && (((before === "with" || before === "from" || before === "by") && solid(i + 1))
      || (before === "with" && key[i + 1] === "and" && link(i + 1) && solid(i + 2) && !orgCap(i + 2)));
    const cued = afterTitle || afterRole || named || afterVerb || greeted || introduced || paired;
    const listed = GIVEN.has(name) && (cap[i] || caps[i] || name.length > 3);
    const ambiguous = cap[i] && AMBIGUOUS.has(name);
    let person = false, start = false, wide = false;
    if (listed || (cued && (chain(i) || ambiguous))) person = start = true;
    else if (ambiguous && (known(i) || (first[i] && commonWord(name)))) {
      // A month, a country or a title has its capital for another reason, and so does the first word of a sentence.
      // "Mark Johnson", "Will said" and "Mark's laptop" are names. "Mark the file" and "May was busy" are not.
      const next = link(i) ? key[i + 1] : "";
      const surname = link(i) && solid(i + 1) && !GIVEN.has(next) && !orgCap(i + 1);
      const acts = PERSON_VERBS.has(next) || (!AMBIGUOUS_WEAK.has(name) && (AUXILIARIES.has(next) || /['’]s$/.test(words[i].word)));
      person = start = surname || acts;
    } else if (ambiguous) {
      // "I saw Grace" is a person. "Star Wars" and "Best Buy" are names of something else.
      start = !labelled(i);
      person = start && !(link(i) && cap[i + 1] && commonWord(key[i + 1]) && !AMBIGUOUS.has(key[i + 1]));
    } else if (!cap[i] && !caps[i] && /^\p{Ll}[\p{Ll}'-]{2,}$/u.test(name) && !known(i) && !commonWord(name) && !PROFANITY.has(name)) {
      // A lower-cased name after a cue: "dr zorvane", "a colleague called zorvane", and any cue in an uncased transcript.
      // In a cased one "my friend zorvane is here" counts too, but only before a verb or a stop: "my husband snores" is not a name.
      const next = link(i) ? key[i + 1] : "";
      const close = KIN.has(before) && direct && POSSESSIVES.has(key[i - 2])
        && (!link(i) || AUXILIARIES.has(next) || PERSON_VERBS.has(next) || next === "and" || next === "who");
      person = start = (PLAIN_TITLES.has(before) && afterTitle) || named || close
        || (!cased && (afterRole || afterVerb || greeted || introduced));
    }
    if (!start) {
      // "King Street" and "Main Street" are made of ordinary words, so the street word is what gives them away.
      if (cap[i] && !DETERMINERS.has(name) && link(i) && cap[i + 1] && STREET_WORDS.has(key[i + 1])) start = true;
      else if (proper(i)) start = true;
      // "Hotel Zorvane", "University of Sharjah", "Bank of America".
      else if (orgCap(i) && link(i) && ((!first[i] && solid(i + 1)) || (key[i + 1] === "of" && link(i + 1)
        && (solid(i + 2) || opener(i + 2) || famous(i + 2))))) start = true;
      // After "I live in" or "I work at" a country, a well-known company or "the Ministry of Education" is private too.
      else if ((famous(i) || (cap[i] && OPENERS.has(name) && link(i) && famous(i + 1)) || (orgCap(i) && link(i) && key[i + 1] === "of"))
        && direct && link(i - 1) && AFFILIATION.test([key[i - 4], key[i - 3], key[i - 2], key[i - 1]].join(" "))) start = wide = true;
    }
    if (!start) continue;
    let end = i, org = orgCap(i), street = false;
    const grows = (j) => solid(j) || (j < count && cap[j] && AMBIGUOUS.has(key[j]) && !CALENDAR.has(key[j]))
      || (wide && j < count && (cap[j] || caps[j]) && !CALENDAR.has(key[j]));
    while (end - i < 6 && link(end)) {
      const next = end + 1;
      if (orgCap(next)) { end = next; org = true; street ||= STREET_WORDS.has(key[next]); }
      else if (grows(next) || (listed && !cap[i] && GIVEN.has(key[next]))) end = next;
      else if (NAME_PARTICLES.has(key[next]) && link(next) && grows(next + 1)) end = next + 1;
      else if (NAME_PARTICLES.has(key[next]) && link(next) && NAME_PARTICLES.has(key[next + 1]) && link(next + 1) && grows(next + 2)) end = next + 2;
      else if (initial(next) && link(next) && grows(next + 1)) end = next + 1;
      else if (org && (key[next] === "of" || key[next] === "for") && link(next) && (solid(next + 1) || opener(next + 1) || famous(next + 1) || grows(next + 1))) end = next + 1;
      else if (opener(next)) end = next;
      else break;
    }
    // A lower-case institution after the name still makes a place: "mohamed bin zayed university", "baker street".
    if (link(end) && !cap[end + 1] && PLACE_WORDS.has(key[end + 1])) {
      end++; org = true; street ||= STREET_WORDS.has(key[end]);
    }
    let from = i;
    // A title is part of a place name: "Sheikh Zayed Road", "King Fahd Hospital".
    while (org && from > free && cap[from - 1] && NAME_TITLES.has(key[from - 1]) && link(from - 1)) from--;
    // Particles and initials in front belong to the name: "de Souza", "van der Berg", "J. K. Rowling".
    if (i > free && !cap[i - 1] && link(i - 1) && LEADING_PARTICLES.has(before)) from--;
    else if (i > free + 1 && link(i - 1) && link(i - 2) && NAME_PARTICLES.has(before) && NAME_PARTICLES.has(key[i - 2])) from -= 2;
    for (let letters = 0; letters < 3 && from > free && initial(from - 1) && link(from - 1); letters++) from--;
    const acts = link(end) && PERSON_VERBS.has(key[end + 1]);
    spans.push({ from, end, org, label: street ? "Address" : org ? "Other name" : person || acts ? "Name" : "Other name" });
    free = end + 1;
    i = end;
  }
  // "Omar and Zorvane", "Sara, Kwame and Omar": a name listed beside a person is a person too.
  const beside = (a, b) => {
    const between = b.from - a.end - 1;
    if (between > 1 || a.org || b.org || !samePassage(words, a.end, b.from) || breaks(a.end)) return;
    if (between ? !["and", "or", "&"].includes(key[a.end + 1]) : !endsClause(words[a.end].word)) return;
    if (a.label === "Name" && b.label === "Other name" && !caps[b.from]) b.label = "Name";
    if (b.label === "Name" && a.label === "Other name" && !caps[a.from]) a.label = "Name";
  };
  for (let s = 1; s < spans.length; s++) beside(spans[s - 1], spans[s]);
  for (let s = spans.length - 1; s > 0; s--) beside(spans[s - 1], spans[s]);
  return spans.map(({ from, end, label }) => [from, end, label]);
}

export function normalizeDigits(text) {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) - (digit <= "٩" ? 0x660 : 0x6f0)));
}

function normalizeTerm(text) {
  return normalizeDigits(text).normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cf}ـ]/gu, "")
    .replace(/[ىی]/g, "ي").replace(/ک/g, "ك");
}

function terms(text) {
  return normalizeTerm(text).replace(/['’ʼ]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function wordKey(text) {
  return terms(text).join("");
}

function transcriptTokens(words) {
  return words.flatMap(({ word }, wordIndex) => terms(word).map((term) => ({ term, wordIndex })));
}

function wordRange(words, startIndex, endIndex) {
  const end = Math.max(...words.slice(startIndex, endIndex + 1).map((word) => word.end));
  return { startIndex, endIndex, start: words[startIndex].start, end };
}

function samePassage(words, startIndex, endIndex, maxGap = .95) {
  for (let index = startIndex + 1; index <= endIndex; index++) {
    if (words[index].start - words[index - 1].end > maxGap) return false;
  }
  return true;
}

function matchTokens(words, tokens, needles) {
  if (!needles.length) return [];
  const numeric = needles.every((term) => /^\d+$/.test(term));
  const target = needles.join("");
  const results = new Map();
  for (let first = 0; first < tokens.length; first++) {
    let last = first;
    if (numeric) {
      let match = "";
      while (last < tokens.length && /^\d+$/.test(tokens[last].term) && match.length < target.length) {
        match += tokens[last++].term;
      }
      if (match !== target) continue;
      last--;
    } else {
      last = first + needles.length - 1;
      if (!needles.every((needle, offset) => tokens[first + offset]?.term === needle)) continue;
    }
    const startIndex = tokens[first].wordIndex;
    const endIndex = tokens[last].wordIndex;
    if (samePassage(words, startIndex, endIndex)) {
      results.set(startIndex + ":" + endIndex, wordRange(words, startIndex, endIndex));
    }
  }
  return [...results.values()];
}

export function findOccurrences(words, query) {
  return matchTokens(words, transcriptTokens(words), terms(query));
}

export function readPrivatePhrases(value) {
  const phrases = new Map();
  for (const line of value.split(/\r?\n/)) {
    const phrase = line.trim();
    if (!phrase) continue;
    if (phrase.length > 120) throw new Error("Keep each phrase at 120 characters or fewer.");
    const tokens = terms(phrase);
    if (!tokens.length) throw new Error("Each phrase needs a word or number.");
    const key = tokens.every((term) => /^\d+$/.test(term)) ? tokens.join("") : tokens.join(" ");
    if (!phrases.has(key)) phrases.set(key, phrase);
  }
  if (phrases.size > 30) throw new Error("Enter up to 30 different phrases.");
  return [...phrases.values()];
}

export function findPrivateMatches(words, phrases) {
  const tokens = transcriptTokens(words);
  const matches = new Map();
  let unmatched = 0;
  for (const phrase of phrases) {
    const occurrences = matchTokens(words, tokens, terms(phrase));
    if (!occurrences.length) unmatched++;
    for (const match of occurrences) matches.set(match.startIndex + ":" + match.endIndex, match);
  }
  return { matches: [...matches.values()].sort((a, b) => a.startIndex - b.startIndex || a.endIndex - b.endIndex), unmatched };
}

export function auditTranscript(words, originalWords, suggestions, spans, sampleRate, privatePhrases = []) {
  const phrases = new Set(privatePhrases);
  for (const { text, start, end } of suggestions) {
    if (spans.some(([first, last]) => start >= first / sampleRate && end <= last / sampleRate)) phrases.add(text);
  }
  for (const [first, last] of spans) {
    const inRange = originalWords.filter(({ start, end }) => (start + end) / 2 >= first / sampleRate
      && (start + end) / 2 < last / sampleRate);
    if (inRange.length > 0 && inRange.length <= 8) phrases.add(inRange.map(({ word }) => word).join(" "));
  }
  const repeats = new Set();
  for (const match of findPrivateMatches(words, phrases).matches) {
    for (let index = match.startIndex; index <= match.endIndex; index++) repeats.add(index);
  }
  const overlaps = new Set();
  words.forEach(({ start, end }, index) => {
    const position = (start + end) / 2;
    if (spans.some(([first, last]) => position >= first / sampleRate && position < last / sampleRate)) overlaps.add(index);
  });
  return { repeats, overlaps };
}

export function readWords(payload, duration) {
  if (!Array.isArray(payload?.words)) throw new Error("The local engine sent an invalid transcript.");
  return payload.words.flatMap((item) => {
    const word = typeof item?.word === "string" ? item.word.trim().replace(/\s+/g, " ") : "";
    if (!word || !Number.isFinite(item.start) || !Number.isFinite(item.end)) return [];
    const start = Math.max(0, item.start);
    const end = Math.min(duration, item.end);
    return end > start ? [{ word, start, end }] : [];
  }).sort((a, b) => a.start - b.start);
}

export function findDetailSuggestions(words) {
  function mapText(transform) {
    const offsets = [];
    const lengths = [];
    let text = "";
    for (const { word } of words) {
      if (offsets.length) text += " ";
      offsets.push(text.length);
      const part = transform(word);
      lengths.push(part.length);
      text += part;
    }
    return { text, offsets, lengths };
  }
  const raw = mapText((word) => word);
  const normalized = mapText(normalizeTerm);
  const results = [];
  // Words already inside a detail. The first rule to claim a word keeps it, so the order of the rules is their priority.
  const taken = new Uint8Array(words.length);
  // The first word that ends after a position in the joined text. A binary search, because this runs for every match.
  function wordAt({ offsets, lengths }, position) {
    let low = 0, high = offsets.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (offsets[middle] + lengths[middle] > position) high = middle;
      else low = middle + 1;
    }
    return low;
  }
  function addWords(label, startIndex, endIndex) {
    if (startIndex < 0 || endIndex < startIndex || endIndex >= words.length || !samePassage(words, startIndex, endIndex)) return false;
    for (let index = startIndex; index <= endIndex; index++) if (taken[index]) return false;
    taken.fill(1, startIndex, endIndex + 1);
    results.push({
      label,
      text: words.slice(startIndex, endIndex + 1).map(({ word }) => word).join(" ").replace(/[.،,؛;!?؟]+$/, ""),
      ...wordRange(words, startIndex, endIndex),
    });
    return true;
  }
  function add(label, [from, to], projection = normalized) {
    let endIndex = wordAt(projection, to - 1);
    if (endIndex >= words.length || projection.offsets[endIndex] >= to) endIndex--;
    return addWords(label, wordAt(projection, from), endIndex);
  }
  // A name that runs into an earlier detail keeps the words that are still free.
  function addFree(label, startIndex, endIndex) {
    for (let from = startIndex; from <= endIndex; from++) {
      if (taken[from]) continue;
      let to = from;
      while (to < endIndex && !taken[to + 1]) to++;
      addWords(label, from, to);
      from = to;
    }
  }

  function detect(label, regex, group = 0, projection = normalized) {
    for (const match of projection.text.matchAll(regex)) add(label, match.indices[group], projection);
  }
  const { text, offsets, lengths } = normalized;

  // A cleanly written address first, so the looser spaced form below cannot run on into the next sentence.
  detect("Email address", /\b[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/dg);
  detect("Email address", /\b[a-z0-9._%+-]+\s*@\s*[a-z0-9-]+(?:\.[a-z0-9-]+)*\s*\.\s*[a-z]{2,24}\b/dg);
  detect("Email address", /(?:\b(?:e-?mail(?: address)?)(?:\s+is)?|بريدي(?: الالكتروني)?|البريد الالكتروني)(?:\s+هو)?\s*[:،,-]?\s*([a-z0-9._%+-]+(?:\s+(?:dot|نقطة|دوت)\s+[a-z0-9._%+-]+)*\s+(?:at|ات|على)\s+[a-z0-9-]+(?:\s+(?:dot|نقطة|دوت)\s+[a-z0-9-]+)*\s+(?:dot|نقطة|دوت)\s+[a-z]{2,24}\b)/dgu, 1);
  // A spoken address with no cue: "omar dot hassan at example dot com", "zorvane ninety nine at gmail".
  // An everyday word before "at" ("look at example dot com") is not a mailbox, so there only the site is flagged below.
  const spokenEnding = "com|org|net|edu|gov|io|ai|co|ae|uk|app|dev|me|info";
  const spokenNumbers = [...Object.keys(DIGIT_WORDS), ...Object.keys(TENS_WORDS)].join("|");
  const spokenEmail = new RegExp("(?<![\\p{L}\\d])([a-z0-9._%+-]+)((?: (?:dot|underscore|dash|hyphen) [a-z0-9._%+-]+)*(?: (?:" + spokenNumbers + "))*)"
    + " at (?:(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|icloud|protonmail)(?: dot [a-z]{2,6}){0,2}|[a-z0-9-]+(?: dot [a-z0-9-]+)* dot (?:"
    + spokenEnding + "))(?![\\p{L}\\d])", "dgu");
  for (const match of text.matchAll(spokenEmail)) {
    if (match[2] || /\d/.test(match[1]) || !commonWord(match[1])) add("Email address", match.indices[0]);
  }

  // Links: a scheme or "www", a bare domain on a known ending (so "e.g." and "node.js" are left alone), the same said
  // aloud, IP addresses and social handles. They share a label because a listener treats them the same way.
  const endings = "com|org|net|edu|gov|io|ai|co|app|dev|me|info|biz|uk|ae|sa|qa|kw|bh|om|eg|in|pk|de|fr|es|it|nl|ca|au|us|eu|ch|se|jp|cn|ru|br|tv"
    + "|xyz|online|site|tech|store|cloud|link";
  detect("Web address", /(?<![\p{L}\d@.])(?:https?:\/\/|www\.)[^\s,;]+/dgu);
  detect("Web address", new RegExp("(?<![\\p{L}\\d@._-])(?:[a-z0-9-]+\\.)+(?:" + endings + ")(?:\\/[^\\s,;]*)?(?![\\p{L}\\d-])", "dgu"));
  for (const match of text.matchAll(new RegExp("(?<![\\p{L}\\d])(?:(?:www|w w w) dot )?([a-z0-9-]+)(?: dot [a-z0-9-]+)* dot (?:" + spokenEnding
    + ")(?![\\p{L}\\d])(?: (?:forward )?slash [a-z0-9-]+)*", "dgu"))) {
    // "the dot com boom" is not a site.
    if (!DETERMINERS.has(match[1])) add("Web address", match.indices[0]);
  }
  for (const match of text.matchAll(/(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?!\d|\.\d)/dg)) {
    if (match.slice(1).every((part) => part < 256)) add("Web address", match.indices[0]);
  }
  detect("Web address", /(?<![\d.])\d{1,3}(?: dot \d{1,3}){3}(?!\d)/dg);
  // The hardware address of a network card names one device.
  detect("ID number", /(?<![\p{L}\d])(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}(?![\p{L}\d])/dgu);
  detect("Web address", /(?<![\p{L}\d._%+-])@[a-z0-9_][a-z0-9_.]{1,29}/dgu);
  // A handle said aloud needs a cue. An everyday word after it ("my login is failing") is a remark, not a handle.
  const social = "instagram|insta|twitter|tiktok|snapchat|telegram|github|linkedin|facebook|discord|skype|youtube|twitch|reddit";
  for (const cue of [
    "\\b(?:(?:" + social + ")(?: (?:handle|username|account|profile|id|name))?|user ?name|handle|login|user id|screen name|gamertag) (?:is|was) (?:at )?",
    "\\b(?:on (?:" + social + ") (?:as|at|it's|is)|(?:follow|dm|tag|ping|add|find|message) (?:me|us|him|her|them) at) ",
  ]) {
    for (const match of text.matchAll(new RegExp(cue + "([a-z0-9_.:@-]+)((?: (?:underscore|dot|dash|hyphen) [a-z0-9_.-]+)*)", "dg"))) {
      const name = match[1].replace(/[.,]+$/, "");
      if (match[2] || /[\d_.:@]/.test(name) || !commonWord(name)) add("Web address", [match.indices[1][0], match.indices[0][1]]);
    }
  }

  // A password can be any word, so the cue alone decides. Remarks about it ("is not working") are left alone.
  for (const match of text.matchAll(/\b(?:password|passphrase|pass phrase|wi-?fi (?:password|key)|secret (?:word|key)|api key|access token|security answer)(?: for [a-z' ]{1,24}?)? (?:is|was) \S/dg)) {
    const first = wordAt(normalized, match.indices[0][1] - 1);
    if (PASSWORD_REMARKS.has(bare(words[first].word).toLowerCase())) continue;
    let last = first;
    // Passwords are read out in pieces: "tiger one two three", "sunset underscore 4 9 T".
    while (last + 1 < words.length && last - first < 12 && samePassage(words, last, last + 1) && !endsClause(words[last].word)) {
      const piece = bare(words[last + 1].word);
      if (!/^(?:\d+|[B-HJ-Z]|capital|uppercase|lowercase|underscore|dash|hyphen|dot|hash|dollar|star)$/.test(piece) && !NUMBER_WORDS.has(piece.toLowerCase())) break;
      last++;
    }
    addWords("Access code", first, last);
  }

  // A street address: a house number, capitalised words and a street word. Then one given after "I live at",
  // P.O. boxes, and British and Canadian postcodes, whose shape gives them away.
  const houseWords = [...Object.keys(DIGIT_WORDS), ...Object.keys(TENS_WORDS)].filter((word) => word.length > 2);
  const house = "\\d{1,5}[A-Za-z]?|(?:" + houseWords.map((word) => "[" + word[0].toUpperCase() + word[0] + "]" + word.slice(1)).join("|")
    + ")(?:[- ](?:" + houseWords.join("|") + "))?";
  for (const match of raw.text.matchAll(new RegExp("(?<![\\p{L}\\d])(" + house + "),? (?:[\\p{Lu}\\d][\\p{L}\\d'\\u2019-]* ){1,4}?(?:Street|St|Road|Rd|Avenue"
    + "|Ave|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Way|Terrace|Close|Crescent|Square|Highway|Hwy|Parkway|Circle|Row|Walk|Alley"
    + "|Plaza|Gardens|Grove|Mews|Quay|Heights)(?![\\p{L}\\d])(?: (?:North|South|East|West|[NS][EW]?|[EW])(?![\\p{L}\\d]))?", "dgu"))) {
    // "In 2019 Wall Street fell" opens with a year, not a house number.
    if (!/^(?:19|20)\d{2}$/.test(match[1])) add("Address", match.indices[0], raw);
  }
  detect("Address", /\b(?:[Aa]ddress is|(?:[Ll]ive|[Ll]ives|[Ll]ived|[Ll]iving|[Ss]tay|[Ss]taying|[Ll]ocated|[Rr]eside|[Rr]esides) (?:at|on)|(?:[Dd]eliver|[Ss]hip|[Ss]end) (?:it |them )?to) ((?:(?:[Nn]umber|[Nn]o\.?) )?\d{1,5}[A-Za-z]?,?(?: [\p{Lu}][\p{L}'\u2019-]*,?){1,5})/dgu, 1, raw);
  detect("Address", /\b(?:p\.?\s?o\.?\s?box|post office box)(?:\s+(?:number|no\.?))?\s+\d+[a-z]?/dg);
  detect("Address", /(?<![\p{L}\d])(?:[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}|[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d)(?![\p{L}\d])/dgu, 0, raw);
  // Map coordinates: two figures with four or more decimals each pin down a building.
  detect("Address", /(?<![\d.])-?\d{1,3}\.\d{4,},? -?\d{1,3}\.\d{4,}(?!\d)/dg);

  // Money is private when it is someone's own: "my salary is 18,500", "the rent is two thousand". Other prices are not.
  detect("Number", new RegExp("\\b(?:salary|income|wages?|bonus|paycheck|net worth|savings|mortgage|rent|debt|balance)(?: (?:is|was|of|at|around|about|roughly|only|just))+ "
    + "((?:(?:aed|usd|eur|gbp|sar|dhs|rs)\\.? )?[$£€]?\\d[\\d,.]*[km]?(?![\\d%]| percent)|(?:(?:a|and|hundred|thousand|million|" + spokenNumbers
    + ")[ -])*(?:hundred|thousand|million|" + spokenNumbers + ")(?![a-z]))", "dg"), 1);

  // A date of birth or an expiry date, in figures or in words. Other dates are left alone unless written in full figures,
  // which the second rule takes: "12/05/1990" could be anyone's birthday.
  const month = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
  const day = "(?:[0-3]?\\d(?:st|nd|rd|th)?(?!\\d)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth"
    + "|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty[- ](?:first|second|third|fourth|fifth|sixth|seventh"
    + "|eighth|ninth)|thirtieth|thirty[- ]first)";
  const year = "(?:(?:19|20)\\d{2}(?!\\d)|(?:nineteen|twenty|two thousand)(?:[ -](?:and|hundred|" + spokenNumbers + ")){1,3})";
  const date = ["\\d{1,4}[/.-]\\d{1,2}[/.-]\\d{1,4}", "(?:the )?" + day + "(?: of)? " + month + "(?:,? (?:of )?" + year + ")?",
    month + " (?:the )?" + day + "(?:,? " + year + ")?", month + ",? (?:of )?" + year, "\\d{1,2}[/.-]\\d{1,2}(?![\\d/-]|\\.\\d)",
    "\\d{1,2} \\d{1,2} \\d{2,4}(?!\\d)", year].join("|");
  detect("Date", new RegExp("\\b(?:born|birthday|birth ?date|date of birth|d\\.?o\\.?b\\.?|expir(?:y|es|ed|ation|ing)(?: date)?|valid (?:until|till|thru|through)"
    + "|anniversary|appointment|admitted|discharged|diagnosed)(?:[\\s,:\\u2013-]+(?:is|was|on|in|of|at|date|day|falls|will be|back))*[\\s,:\\u2013-]+(" + date + ")", "dg"), 1);
  for (const match of text.matchAll(/(?<![\d/.-])(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4})(?![\d/-]|\.\d)/dg)) {
    const [a, b, c] = [match[1], match[3], match[4]].map(Number);
    const yearFirst = match[1].length === 4;
    const dated = yearFirst ? a >= 1900 && a <= 2100 && match[4].length <= 2
      : match[1].length <= 2 && (match[4].length === 2 || (match[4].length === 4 && c >= 1900 && c <= 2100));
    const parts = yearFirst ? [b, c] : [a, b];
    if (dated && parts.every((part) => part >= 1 && part <= 31) && parts.some((part) => part <= 12)) add("Date", match.indices[0]);
  }

  // A cue says what the number after it is, so a short one counts too: [label, cue, fewest characters, letters allowed].
  // With letters allowed the value may be a reference such as "N1234567", "4B" or "ABC 1234".
  const cuePatterns = [
    ["ID number", /\b(?:(?:employee|staff|personnel|student|member|membership|patient|national|passport|emirates|civil|tax|voter|badge|customer|visa|insurance|policy|claim|case|ticket|order|booking|reservation|confirmation|reference|tracking|invoice|receipt|serial|registration|vehicle|flight|file|record|permit|loyalty|licen[cs]e|nhs|medicare|medicaid|health|hospital|residency|iqama|aadhaar|cnic|labou?r|meeting|conference|webinar)\s+(?:id|i\.?d\.?|number|no\.?|code|reference|ref)(?: number)?|(?:(?:licen[cs]e|number|registration) )?plates?(?: number)?|passport|emirates id|vin|imei|pnr)\b/g, 3, true],
    ["Phone number", /\b(?:(?:phone|callback|mobile|telephone|cell|cellphone|contact|whatsapp|fax|landline|home|work|office) number|(?:call|text|reach|ring|message) (?:me|him|her|us|them) (?:at|on)\b)/g, 7],
    ["Phone number", /\b(?:extension|ext\.?)(?=\s)/g, 2],
    ["Address", /\b(?:flat|apartment|apt\.?|room|suite|villa|locker|plot|(?:house|building|unit|door|street) (?:number|no\.?)|postal code|post ?code|zip(?: code)?)(?=\s)/g, 1, true],
    ["Account number", /\b(?:(?:bank )?account(?: number| no\.?)?|(?:credit |debit |bank |visa |master)?card(?: number| no\.?)?|social security(?: number)?|ssn|iban|routing(?: number)?|sort code|national insurance(?: number)?)\b/g, 4, true],
    // "code" alone counts, except where it names something public: "error code 404", "area code 212", "dress code".
    ["Access code", /\b(?:(?:access|door|entry|security|verification|one[- ]time|unlock|gate|alarm|garage|lock|activation|authentication|login|recovery|reset|two[- ]factor|2fa) code|passcode|pin(?: code| number)?|otp|cvv|cvc|security number|combination|(?<!\b(?:error|status|exit|response|http|area|country|dialing|dialling|color|colour|promo|discount|coupon|voucher|referral|source|bar|qr|dress|morse|zip|postal|post|sort) )code)\b/g, 3, true],
    ["Phone number", /(?:^|[^\p{L}])(?:رقم (?:هاتفي?|جوالي?|تليفوني?|الهاتف|الجوال|التليفون|الموبايل|المحمول)|رقمي)(?!\p{L})/gu, 7],
    ["Access code", /(?:^|[^\p{L}])(?:(?:رمز|كود) (?:الدخول|الوصول|الباب|التحقق|التفعيل|الامان)|الرمز السري|الرقم السري)(?!\p{L})/gu, 3],
    ["Account number", /(?:^|[^\p{L}])رقم (?:الحساب|حسابي|البطاقة|بطاقتي)(?!\p{L})/gu, 4],
  ];
  for (const [label, cue, min, coded] of cuePatterns) {
    for (const match of text.matchAll(cue)) {
      const afterCue = match.index + match[0].length;
      const connector = text.slice(afterCue).match(/^[\s:،,=–-]*(?:(?:is|هو|هي)[\s:،,=–-]+)?/u)[0];
      // Small words between the cue and the value: "flat number 4B", "the PIN was 4829".
      const filler = text.slice(afterCue + connector.length).match(/^(?:(?:number|no\.?|is|was|are)[\s:,=-]+){0,2}/)[0];
      const start = afterCue + connector.length + filler.length;
      const first = wordAt(normalized, start);
      if (first >= words.length || (first > 0 && !samePassage(words, first - 1, first))) continue;
      let position = first;
      let characters = 0;
      let repeat = 1;
      let end = start;
      // Whether any piece was a number, and whether the value ended its sentence.
      let valued = false, closed = false;
      while (position < words.length && position - first < 20) {
        if (position > first && !samePassage(words, position - 1, position)) break;
        const offset = offsets[position];
        const token = text.slice(Math.max(start, offset), offset + lengths[position]);
        const cleaned = token.replace(/[.،,!?؛؟;:]+$/, "");
        const multiplier = cleaned === "double" ? 2 : cleaned === "triple" ? 3 : 1;
        if (multiplier > 1 && repeat === 1) {
          repeat = multiplier;
          position++;
          continue;
        }
        const parts = cleaned.split(/[ -]/);
        const digitCount = cleaned.replace(/\D/g, "").length;
        const formattedNumber = digitCount > 0 && /^[+()\d .،,٬٫–−-]+$/.test(cleaned);
        const spokenNumber = parts.every((part) => NUMBER_WORDS.has(part) || NUMBER_WORDS.has(part.replace(/^و/, "")));
        // A reference piece has a digit in it or, like the "ABC" of a number plate, is a few capitals. "2nd" is neither.
        const lettered = coded && !spokenNumber && !formattedNumber && /^[a-z0-9-]+$/.test(cleaned) && !/^\d+(?:st|nd|rd|th)$/.test(cleaned)
          && (digitCount > 0 || /^[A-Z]{1,4}[.,;:!?]*$/.test(words[position].word));
        if ((!spokenNumber && !formattedNumber && !lettered) || (repeat > 1 && (formattedNumber ? digitCount : parts.length) !== 1)) break;
        characters += lettered ? cleaned.replace(/-/g, "").length : (formattedNumber ? digitCount : parts.length) * repeat;
        valued ||= !lettered || digitCount > 0;
        repeat = 1;
        end = offset + lengths[position];
        position++;
        closed = /[.!?;]$/.test(token);
        if (/[.!?؛؟;]$/.test(token)) break;
      }
      // "extension 5 days" and "room 2 people" are measures, not an extension or a room.
      const measure = !closed && position < words.length && UNIT_WORDS.has(bare(words[position].word).toLowerCase());
      // The draft is checked while someone is still speaking, so a number at the very end may be unfinished:
      // "my phone number is 05". It is flagged from its second digit. "Call me at 5" is a time, so that cue
      // also needs the leading zero or plus of a phone number.
      const unfinished = position >= words.length && (!/\b(?:at|on)$/.test(match[0]) || /^[+0]/.test(text.slice(start)));
      if (valued && !measure && characters >= (unfinished ? Math.min(min, 2) : min) && characters <= 34) add(label, [start, end]);
    }
  }

  detect("Phone number", /(?<![\p{L}\d])\+[1-9]\d{0,2}(?:[ ()\u00a0.،–-]*\d){6,13}(?!\d)/dgu);
  detect("Phone number", /(?<![\p{L}\d])(?:1[ .،–-]+)?\(?[2-9]\d{2}\)?[ .،–-]*[2-9]\d{2}[ .،–-]*\d{4}(?![\p{L}\d])/dgu);
  detect("Phone number", /(?<![\p{L}\d])(?:05\d[ .،–-]+\d{3}[ .،–-]+\d{4}|05\d{8}|01[0125]\d[ .،–-]+\d{3}[ .،–-]+\d{4}|07\d{3}[ .،–-]+\d{6})(?![\p{L}\d])/dgu);
  // An IBAN, then every other long number, plate, reference and spelled-out word.
  detect("Account number", /(?<![\p{L}\d])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?(?![\p{L}\d])/dgu, 0, raw);
  for (const [first, last, label] of findNumbers(words)) addWords(label, first, last);

  // Names come after the numbers, so the letters of a plate or a reference are not taken for a name.
  for (const [first, last, label] of findNames(words)) addFree(label, first, last);
  for (const match of raw.text.matchAll(/\b(?:[Tt]his is|[Mm]y name is|[Ii][’']m|[Ii] am)\s+([\p{Lu}][\p{L}’'-]+(?:\s+[\p{Lu}][\p{L}’'-]+){1,2})/dgu)) {
    // "This is Human Resources" introduces a department, not a person.
    if (!match[1].split(" ").every((part) => NOT_NAMES.has(bare(part).toLowerCase()))) add("Name", match.indices[1], raw);
  }

  // A name cue can identify a single given name, even with lower-case ASR output.
  const cueName=/\b(?:(?:[Mm]y|[Yy]our|[Hh]is|[Hh]er|[Tt]heir|[Ww]hose|[Tt]he employee['’]s|the colleague['’]s)\s+name\s+(?:is|was)|(?:colleague|coworker|co-worker|employee|manager|client)\s+(?:called|named))[\s,:-]+(\p{L}[\p{L}’'-]*(?:\s+\p{Lu}[\p{L}’'-]+){0,2})/dgu;
  for(const match of raw.text.matchAll(cueName)){
    // "a client called yesterday" and "my name is listed" carry on the sentence: a lower-case name is never an everyday word.
    const first=match[1].split(/\s+/)[0],plain=bare(first).toLowerCase();
    const ordinary=first===first.toLowerCase()&&commonWord(plain)&&!GIVEN.has(plain)&&!AMBIGUOUS.has(plain);
    if(!ordinary&&!/^(unknown|private|missing|not|on|in|the|a|an|unavailable|redacted)\b/i.test(match[1]))add('Name',match.indices[1],raw);
  }
  detect('Name',/(?:^|\s)(?:اسمي|اسمه|اسمها|زميلي|زميلتي)\s+([\p{Script=Arabic}]{2,})/dgu,1);

  const notArabicName = new Set(["اتصل", "اريد", "عندي", "ارسل", "من", "اليوم", "بخصوص", "معكم", "معك", "اتحدث", "هنا", "في", "اعمل", "استطيع", "ساكون", "طالب", "موظف", "مسؤول"]);
  for (const match of normalized.text.matchAll(/(?:^|[^\p{L}])(?:اسمي|معكم|معك|انا)\s+((?:عبد\s+)?[\p{Script=Arabic}]+\s+[\p{Script=Arabic}]+)/dgu)) {
    if (!terms(match[1]).some((term) => notArabicName.has(term))) add("Name", match.indices[1]);
  }

  // Swear words, including forms a transcriber has already masked such as "f***" or "s**t".
  words.forEach(({ word }, i) => {
    const masked = /^\p{L}+[*#]{2,}\p{L}*$/u.test(word.replace(/[.,!?;:]+$/, ""));
    if (masked || PROFANITY.has(bare(word).toLowerCase())) add("Profanity", [raw.offsets[i], raw.offsets[i] + raw.lengths[i]], raw);
  });
  // Once a name has been flagged anywhere, flag every other mention of it. A person's name wins over "Other name".
  const mentioned = new Map();
  for (const { label, startIndex, endIndex } of results) {
    if (label !== "Name" && label !== "Other name") continue;
    for (let part = startIndex; part <= endIndex; part++) {
      const name = bare(words[part].word).toLowerCase();
      if (name.length < 3 || /\d/.test(name) || NAME_PARTICLES.has(name) || NAME_TITLES.has(name) || NAME_ROLES.has(name) || ORG_WORDS.has(name)) continue;
      // Part of a place, such as the "New" of "New York", is an ordinary word on its own.
      if (label === "Other name" && (NOT_NAMES.has(name) || OPENERS.has(name) || commonWord(name))) continue;
      if (label === "Name" || !mentioned.has(name)) mentioned.set(name, label);
    }
  }
  if (mentioned.size) {
    // "Zorvane Maltek approved it. Then Zorvane said so." The second mention shows the first is a person too.
    for (const item of results) {
      if (item.label !== "Other name") continue;
      const parts = words.slice(item.startIndex, item.endIndex + 1).map(({ word }) => bare(word).toLowerCase());
      if (parts.some((part) => mentioned.get(part) === "Name") && !parts.some((part) => ORG_WORDS.has(part))) item.label = "Name";
    }
    words.forEach(({ word }, i) => {
      if (taken[i]) return;
      const core = bare(word), name = core.toLowerCase(), label = mentioned.get(name);
      // A repeat in lower case must not be an everyday word, so "Mark" does not flag every "mark".
      if (label && (/^\p{Lu}/u.test(core) || GIVEN.has(name) || !commonWord(name))) addWords(label, i, i);
    });
  }
  // The same number said again without its cue: "My code is 4829. Yes, 4829."
  const numbers = new Map();
  for (const { label, text: said } of results) {
    const digits = normalizeDigits(said).replace(/\D/g, "");
    if (/number|code/i.test(label) && digits.length >= 4 && digits.length <= 24 && numbers.size < 40) numbers.set(digits, label);
  }
  if (numbers.size) {
    const tokens = transcriptTokens(words);
    for (const [digits, label] of numbers) {
      for (const { startIndex, endIndex } of matchTokens(words, tokens, [digits])) addWords(label, startIndex, endIndex);
    }
  }
  return results.sort((a, b) => a.start - b.start);
}

export function groupWords(words) {
  const groups = [];
  for (const { word, start, end } of words) {
    const previous = groups.at(-1);
    const sentenceEnded = previous && /[.!?؟]$/.test(previous.lastWord);
    if (!previous || start - previous.end > .8 || previous.count >= 17 || (sentenceEnded && previous.count >= 6)) {
      groups.push({ start, end, lastWord: word, count: 1 });
    } else {
      previous.end = Math.max(previous.end, end);
      previous.lastWord = word;
      previous.count++;
    }
  }
  return groups;
}
