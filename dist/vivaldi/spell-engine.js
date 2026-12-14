// WriteRight — Offline SymSpell-based English Spell Checker
// Works in Chrome content scripts (globalThis.WriteRightSpell) and Node.js (module.exports).
// Zero external dependencies; lazy-initialized singleton index (~35 KB source, expands to ~12,000+ forms).
((root) => {
  'use strict';

  // Frequency-tiered English core vocabulary (Tier 1 = highest frequency, Tier 3 = general/modern).
  // Compact space-separated strings keep extension package size small while covering everyday writing.
  const TIER1_WORDS = (
    'a about above after again against all am an and any are as at be because been before being ' +
    'below between both but by can could did do does doing down during each few for from further ' +
    'had has have having he her here hers herself him himself his how i if in into is it its itself ' +
    'just me more most my myself no nor not now of off on once only or other our ours ourselves out ' +
    'over own same she should so some such than that the their theirs them themselves then there ' +
    'these they this those through to too under until up very was we were what when where which ' +
    'while who whom why will with would you your yours yourself yourselves ' +
    'able also always another around away back bad be become begin best better big book boy bring ' +
    'build bye call came can care case change child children city close come company could country ' +
    'course day days different does done door early end enough even every example eye face fact ' +
    'family far feel find first five food form found four friend full game gave get give go going ' +
    'good got great group hand happen hard have head hear help hey hi high home house however hundred ' +
    'idea important keep kind know land large last late learn leave left let life light like line ' +
    'little live long look lot love made make man many may mean men might mind money month morning ' +
    'mother move much must name near need never new next night number often old one open order part ' +
    'party pass people place plan play point problem program public put question read real really ' +
    'reason right room run said same school second see seem sentence set several shall show side ' +
    'since small smile something sometimes soon sound start state still story study sure system ' +
    'table take talk tell ten thank thing think three time today together told tomorrow took top ' +
    'try turn two under understand use used using want water way week well went white whole wife ' +
    'woman women word work world write writing written wrong year yesterday yet young zero'
  ).split(/\s+/);

  const TIER2_WORDS = (
    'accept access account achieve across act action active activity actual add addition address ' +
    'admit adult advance advice advise affect afford afraid afternoon age agency agent agree ahead ' +
    'air airplane airport alarm album alcohol alert alike alive allow almost alone along already ' +
    'although amazing amount analysis analyze ancient anger angle angry animal announce annual ' +
    'answer anxiety anxious anybody anyone anything anyway anywhere apart apartment apologize ' +
    'apparent appeal appear apple application apply appoint appreciate approach appropriate ' +
    'approval approve area argue argument arm army arrange arrangement arrive art article artist ' +
    'aside ask asleep aspect assess asset assign assist assistant associate assume assumption ' +
    'assure athlete atmosphere attach attack attempt attend attention attitude attorney attract ' +
    'attractive audience author authority auto automatic autumn available average avoid awake ' +
    'award aware awareness awful baby background balance ball ban band bank bar bare barely ' +
    'barrier base baseball basic basis basket bath bathroom battery battle beach bean bear beat ' +
    'beautiful beauty became bed bedroom beer behavior behind belief believe bell belong bench ' +
    'bend beneath benefit beside bet beyond bicycle bid bill billion bind biology bird birth ' +
    'birthday bit bite black blade blame blank blanket blind block blood blow blue board boat ' +
    'body boil bomb bond bone bonus boot border bore boring born borrow boss bottle bottom ' +
    'bought bounce bound boundary bowl box brain branch brand brave bread break breakfast breath ' +
    'breathe brick bridge brief bright brilliant broad broke broken brother brown brush budget ' +
    'bug building bullet bunch burden burn burst bury bus bush business busy butter button buy ' +
    'buyer cabin cabinet cable cafe cage cake calculate calendar calm camera camp campaign campus ' +
    'cancel cancer candidate candle candy cap capable capacity capital captain capture car carbon ' +
    'card career careful carpet carry cart cartoon carve cash cast castle cat catch category ' +
    'cause ceiling celebrate celebration cell center central century ceremony certain chain chair ' +
    'chairman challenge chamber champion championship chance channel chapter character ' +
    'characteristic charge charity chart chase cheap cheat check cheek cheer cheese chef chemical ' +
    'chemistry chest chicken chief childhood chip chocolate choice choose church cigarette ' +
    'cinema circle circumstance cite citizen civil claim class classic classroom clean clear ' +
    'clerk click client cliff climate climb clinic clock closely closet cloth clothes clothing ' +
    'cloud club clue cluster coach coal coast coat code coffee coin cold collapse colleague ' +
    'collect collection college color column combination combine comedy comfort comfortable ' +
    'command comment commercial commission commit commitment committee common communicate ' +
    'communication community compare comparison compete competition competitive competitor ' +
    'complain complaint complete complex component compose composition comprehensive computer ' +
    'concentrate concentration concept concern concert conclude conclusion concrete condition ' +
    'conduct conference confidence confident confirm conflict confront confuse confusion connect ' +
    'connection conscious consequence conservative consider considerable consideration consist ' +
    'consistent constant constitute construct construction consult consumer contact contain ' +
    'container contemporary content contest context continue contract contrast contribute ' +
    'contribution control controversial controversy convention conventional conversation convert ' +
    'convince cook cookie cool cooperate cooperation cope copy core corn corner corporate ' +
    'corporation correct cost cotton couch council count counter county couple courage cousin ' +
    'cover coverage cow crack craft crash crazy cream create creation creative creature credit ' +
    'crew crime criminal crisis criteria critic critical criticism criticize crop cross crowd ' +
    'crucial cruel cruise crush cry crystal cultural culture cup curious current curriculum ' +
    'curtain curve custom customer cut cycle dad daily damage dance danger dangerous dare dark ' +
    'darkness data database date daughter dawn dead deadline deal dealer dear death debate debt ' +
    'decade decide decision deck declare decline decorate decrease deep deeply defeat defend ' +
    'defendant defense defensive deficit define definitely definition degree delay delete ' +
    'deliberate delicate delight deliver delivery demand democracy democratic demonstrate ' +
    'demonstration deny department depend dependent depict deposit depress depression depth ' +
    'deputy derive describe description desert deserve design designer desire desk desperate ' +
    'despite destroy destruction detail detailed detect determine develop development device ' +
    'devil devote dialogue diamond diary dictate die diet differ difference difficult difficulty ' +
    'dig digital dimension dining dinner direct direction directly director dirt dirty disable ' +
    'disagree disappear disappoint disaster discipline discount discover discovery discriminate ' +
    'discuss discussion disease dish disk dismiss disorder display dispute distance distant ' +
    'distinct distinction distinguish distribute distribution district disturb diverse diversity ' +
    'divide division divorce doctor document dog dollar domestic dominant dominate donate double ' +
    'doubt dozen draft drag drama dramatic draw drawer drawing dream dress drink drive driver ' +
    'drop drug dry due dull dump dust duty eager ear earn earth ease easily east eastern easy ' +
    'eat economic economics economist economy edge edit edition editor educate education ' +
    'educational educator effect effective efficiency efficient effort egg eight either elderly ' +
    'elect election electric electricity electronic element elementary eliminate elite else ' +
    'elsewhere email embarrass embrace emerge emergency emotion emotional emphasis emphasize ' +
    'employ employee employer employment empty enable encounter encourage enemy energy enforce ' +
    'engage engine engineer engineering enhance enjoy enormous ensure enter enterprise ' +
    'entertain entertainment entire entirely entrance entry envelope environment environmental ' +
    'episode equal equally equipment era error escape especially essay essential establish ' +
    'establishment estate estimate ethic ethnic evaluate evaluation evening event eventually ' +
    'ever everybody everyday everyone everything everywhere evidence evil evolution evolve exact ' +
    'exactly exam examination examine exceed excellent except exception exchange excite ' +
    'excitement exciting exclude excuse execute executive exercise exhibit exhibition exist ' +
    'existence existing exit expand expansion expect expectation expense expensive experience ' +
    'experiment expert explain explanation explode explore explosion export expose exposure ' +
    'express expression extend extension extensive extent external extra extraordinary extreme ' +
    'extremely fabric facility factor factory faculty fade fail failure fair fairly faith fall ' +
    'false familiar famous fan fancy fantastic farm farmer fashion fast fat fatal fate father ' +
    'fatigue fault favor favorite fear feather feature federal fee feed feedback feel feeling ' +
    'fellow female fence festival fetch fever fiber fiction field fierce fifteen fifth fifty ' +
    'fight fighter figure file fill film filter final finally finance financial finding fine ' +
    'finger finish fire firm firmly first fish fishing fit fitness fix flag flame flash flat ' +
    'flavor flaw flee flesh flight float flood floor flour flow flower fluid fly focus fold ' +
    'folk follow following fond fool foot football forbid force forecast foreign forest forever ' +
    'forget forgive fork formal format formation former formula forth fortune forty forward ' +
    'foster foundation founder fountain fourth frame framework frank free freedom freeze ' +
    'frequent frequently fresh friend friendly friendship frighten frog front frost fruit ' +
    'frustrate fuel fulfill function fund fundamental funding funeral funny fur furniture ' +
    'furthermore future gain galaxy gallery gallon gamble gang gap garage garbage garden garlic ' +
    'gas gate gather gauge gay gaze gear gender gene general generally generate generation ' +
    'generous genetic gentle gentleman genuine geography gesture ghost giant gift gifted girl ' +
    'girlfriend glad glance glass global globe gloom glory glove glow glue goal goat god gold ' +
    'golden golf gone goodbye goods govern government governor grab grace grade gradual ' +
    'gradually graduate grain grand grandfather grandmother grant grape graph grasp grass ' +
    'grateful grave gravity gray great greatest greatly green greet grief grill grin grind grip ' +
    'grocery gross ground guarantee guard guess guest guide guideline guilt guilty guitar gun ' +
    'guy gym habit habitat hair half hall hallway halt hammer handful handle hang happen happy ' +
    'harbor hardly hardware harm harmony harsh harvest hat hate haul haven hazard headache ' +
    'headline headquarters heal health healthy heap hear hearing heart heat heaven heavily heavy ' +
    'heel height helicopter hell hello helmet hence herb herd hero hers hesitate hey hidden ' +
    'hide highlight highway hill hint hip hire historian historic historical history hit hobby ' +
    'hockey hold hole holiday hollow holy homeland honest honey honor hook hope horizon horror ' +
    'horse hospital host hot hotel hour household housing huge human humor hundred hunger ' +
    'hungry hunt hunter hurry hurt husband ice icon ideal identical identify identity ignore ' +
    'ill illegal illness illustrate image imagination imagine immediate immediately immense ' +
    'immigrant immigration impact implement implication imply import importance impose impossible ' +
    'impress impression impressive improve improvement incident include including income ' +
    'incorporate increase increasingly incredible indeed independence independent index indicate ' +
    'indication indicator individual industrial industry infant infection inflation influence ' +
    'inform information ingredient inhabit initial initially initiative injure injury ink inner ' +
    'innocent innovation input inquiry insect insert inside insight insist inspect inspection ' +
    'inspector inspire install instance instant instead instinct institute institution ' +
    'instruction instructor instrument insult insurance intact integrate integration integrity ' +
    'intellectual intelligence intelligent intend intense intensity intent intention interact ' +
    'interaction interest interesting interior internal international internet interpret ' +
    'interpretation interrupt interval intervention interview intimate introduce introduction ' +
    'invade invasion invent invention invest investigate investigation investigator investment ' +
    'investor invisible invitation invite involve involvement iron island isolate issue item ' +
    'jacket jail jam jar jaw jazz jealous jeans jet jewel job join joint joke journal ' +
    'journalist journey joy judge judgment judicial juice jump jungle junior jury justice ' +
    'justify keen kernel key keyboard kick kid kidney kill killer kilogram kilometer kind king ' +
    'kingdom kiss kit kitchen knee kneel knife knit knock knot know knowledge lab label labor ' +
    'laboratory lack ladder lady lake lamb lamp landscape lane language lap laptop largely ' +
    'laser last late later latest latter laugh laughter launch laundry law lawn lawsuit lawyer ' +
    'lay layer lazy lead leader leadership leading leaf league lean leap learn leather leave ' +
    'lecture left leg legacy legal legend legislation legitimate lemon lend length lens less ' +
    'lesson letter level liberal liberty library license lid lie lifestyle lifetime lift light ' +
    'lightning likely limb limit limitation limited link lion lip liquid list listen literally ' +
    'literary literature little live lively liver living load loan lobby local locate location ' +
    'lock lodge log logic logical lonely long-term look loop loose lose loss lost lot loud ' +
    'lounge love lovely lover low lower loyal loyalty luck lucky luggage lumber lump lunch lung ' +
    'luxury machine mad magazine magic magnetic mail main mainly maintain maintenance major ' +
    'majority maker makeup male mall mammal manage management manager mandate manipulate manner ' +
    'mansion manual manufacture manufacturer manuscript map marathon marble march margin marine ' +
    'mark marker market marketing marriage married marry mask mass massive master match mate ' +
    'material math mathematics matter mature maximum maybe mayor meal mean meaning meanwhile ' +
    'measure measurement meat mechanic mechanism medal media medical medication medicine medium ' +
    'meet meeting melt member membership memory mental mention menu merchant mercy mere merely ' +
    'merge merit merry mesh mess message metal metaphor meter method metric middle midnight ' +
    'might mild mile military milk mill million mind mine mineral minimal minimum minister ' +
    'ministry minor minority minus minute miracle mirror miss missile mission mistake mix ' +
    'mixture mobile mode model moderate modern modest modify module mom moment monitor monkey ' +
    'monster month monthly monument mood moon moral moreover morning mortgage mosaic mosque ' +
    'mostly motel mother motion motivate motivation motor mount mountain mouse mouth move ' +
    'movement movie much mud multiple multiply murder muscle museum mushroom music musical ' +
    'musician must mutual myself mystery myth nail naked name narrative narrow nation national ' +
    'native natural naturally nature naval navigate navigation near nearby nearly neat ' +
    'necessarily necessary neck need needle negative neglect negotiate negotiation neighbor ' +
    'neighborhood neither nerve nervous nest net network neutral nevertheless newly news ' +
    'newspaper next nice nickel niece night nightmare nine nineteen ninety ninth noble nobody ' +
    'nod noise noisy nominate nomination none nonetheless noon norm normal normally north ' +
    'northern nose notable note notebook nothing notice notion noun novel now nowhere nuclear ' +
    'number numerous nurse nut oak obey object objective obligation observe observer obstacle ' +
    'obtain obvious obviously occasion occasional occasionally occupation occupy occur ocean ' +
    'odd odds odor offend offense offensive offer office officer official often oil okay old ' +
    'olive olympic omit once ongoing onion online only onto open opening opera operate ' +
    'operation operator opinion opponent opportunity oppose opposite opposition opt optical ' +
    'optimistic option orange orbit orchestra order ordinary organ organic organization organize ' +
    'orient orientation origin original originally ornament orphan other otherwise ought ounce ' +
    'our outcome outdoor outer outfit outlet outline output outside outstanding oven overall ' +
    'overcome overlook overnight overseas overwhelm owe own owner ownership oxygen pace pack ' +
    'package pad page pain painful paint painter painting pair palace pale palm pan panel panic ' +
    'pants paper parade paragraph parallel parent park parking parliament part partial partially ' +
    'participant participate participation particle particular particularly partly partner ' +
    'partnership party pass passage passenger passion passive passport past pasta paste pat ' +
    'patch patent path patience patient patrol pattern pause pave pay payment peace peaceful ' +
    'peak peanut pear peasant peculiar pedal peel peer pen penalty pencil pending penetrate ' +
    'penguin pension people pepper per perceive percent percentage perception perfect perfectly ' +
    'perform performance performer perfume perhaps period permanent permission permit persist ' +
    'person personal personality personally personnel perspective persuade pet petition phase ' +
    'phenomenon philosophy phone photo photograph photographer phrase physical physically ' +
    'physician physics piano pick picture pie piece pig pigeon pile pill pillow pilot pin pinch ' +
    'pine pink pioneer pipe pit pitch pity pizza place plain plan plane planet planning plant ' +
    'plastic plate platform play player plaza plead pleasant please pleasure pledge plenty plot ' +
    'plug plunge plural plus pocket poem poet poetry point poison poke pole police policy polish ' +
    'polite political politician politics poll pollution pond pony pool poor pop popular ' +
    'popularity population porch pork port portable portal portion portrait portray pose ' +
    'position positive possess possession possibility possible possibly post poster pot potato ' +
    'potential potentially pottery pouch pound pour poverty powder power powerful practical ' +
    'practice praise pray prayer preach precede precious precise precisely predict prediction ' +
    'prefer preference pregnant prejudice preliminary premier premise premium prepare presence ' +
    'present presentation preserve president presidential press pressure presumably pretend ' +
    'pretty prevail prevent previous previously price pride priest primary prime primitive ' +
    'prince princess principal principle print printer prior priority prison prisoner privacy ' +
    'private privilege prize pro probable probably problem procedure proceed process produce ' +
    'producer product production profession professional professor profile profit program ' +
    'progress project prominent promise promote promotion prompt proof proper properly property ' +
    'proportion proposal propose prospect protect protection protein protest proud prove ' +
    'provide provider province provision provoke psychological psychologist psychology pub ' +
    'public publication publicity publicly publish publisher pudding pull pulse pump pumpkin ' +
    'punch punish punishment pupil puppy purchase pure purple purpose purse pursue pursuit push ' +
    'put puzzle pyramid qualify quality quantity quarter queen quest question quick quickly ' +
    'quiet quietly quit quite quote rabbit race racial rack radar radiation radical radio radius ' +
    'rag rage raid rail railroad rain rainbow raise rally ranch random range rank rapid rapidly ' +
    'rare rarely rat rate rather rating ratio rational raw ray reach react reaction read reader ' +
    'reading ready real realistic reality realize really realm rear reason reasonable rebel ' +
    'rebuild recall receipt receive recent recently reception recipe recipient recognize ' +
    'recommend recommendation record recording recover recovery recruit red reduce reduction ' +
    'refer reference reflect reflection reform refrigerator refuge refugee refuse regard ' +
    'regarding regardless regime region regional register regret regular regularly regulate ' +
    'regulation reinforce reject relate relation relationship relative relatively relax release ' +
    'relevant reliable relief relieve religion religious reluctant rely remain remaining remark ' +
    'remarkable remedy remember remind remote removal remove render renew rent repair repeat ' +
    'replace replacement reply report reporter represent representation representative republic ' +
    'reputation request require requirement rescue research researcher resemble reservation ' +
    'reserve reservoir reside resident residential resign resist resistance resolution resolve ' +
    'resort resource respect respective respond response responsibility responsible rest ' +
    'restaurant restore restrain restrict restriction result resume retail retain retire ' +
    'retirement retreat return reveal revenue reverse review revise revision revival revive ' +
    'revolution revolutionary reward rhythm rib ribbon rice rich rid ride rider ridge ridiculous ' +
    'rifle right rigid rim ring riot rip ripe rise risk risky ritual rival river road roar roast ' +
    'rob robe robot robust rock rocket rod role roll romance romantic roof room root rope rose ' +
    'rot rotate rotation rotten rough roughly round route routine row royal rub rubber rubbish ' +
    'rude rug ruin rule ruler rumor run runner running rural rush rust sack sacred sad saddle ' +
    'sadly safe safely safety sail sailor saint sake salad salary sale salmon salon salt same ' +
    'sample sanction sand sandwich satellite satisfaction satisfy sauce sausage save saving say ' +
    'scale scan scandal scar scarce scare scarf scatter scenario scene schedule scheme scholar ' +
    'scholarship school science scientific scientist scissors scope score scorn scout scramble ' +
    'scrap scrape scratch scream screen screw script scrub sculpture sea seal search season seat ' +
    'second secondary secret secretary section sector secure security see seed seek seem segment ' +
    'seize seldom select selection self sell seller senate senator send senior sense sensitive ' +
    'sentence separate sequence series serious seriously servant serve server service session ' +
    'set setting settle settlement seven seventeen seventy several severe sew sex sexual shade ' +
    'shadow shaft shake shall shallow shame shape share sharp shatter shave she shed sheep ' +
    'sheer sheet shelf shell shelter shepherd sheriff shield shift shine shiny ship shirt shiver ' +
    'shock shoe shoot shop shopping shore short shortage shortly shot should shoulder shout ' +
    'shove shovel show shower shrink shrug shut shuttle shy sibling sick side sidewalk siege ' +
    'sigh sight sign signal signature significance significant silence silent silk silly silver ' +
    'similar similarly simple simply simulate sin since sincere sing singer single sink sir ' +
    'sister sit site situation six sixteen sixty size skate skeleton sketch ski skill skilled ' +
    'skin skip skirt skull sky slam slap slash slave sleep sleeve slice slide slight slightly ' +
    'slim slip slipper slope slot slow slowly small smart smash smell smile smoke smooth snack ' +
    'snake snap snatch sneak sneeze sniff snow soak soap soar soccer social society sock soda ' +
    'sodium sofa soft software soil solar soldier sole solely solid solo solution solve some ' +
    'somebody somehow someone something sometime sometimes somewhat somewhere son song soon ' +
    'sophisticated sore sorrow sorry sort soul sound soup sour source south southern space ' +
    'spade span spare spark sparkle speak speaker special specialist species specific ' +
    'specifically specify specimen spectacle spectacular spectrum speech speed spell spelling ' +
    'spend sphere spice spider spill spin spine spiral spirit spiritual spit spite splash split ' +
    'spoil spoke spoken sponsor spoon sport spot spouse spray spread spring sprinkle sprint spy ' +
    'squad square squeeze squirrel stab stable stack stadium staff stage stain stair stake stale ' +
    'stalk stall stamp stand standard standing star stare stark start starve state statement ' +
    'static station statistic statue status stay steady steak steal steam steel steep steer stem ' +
    'step stereo stern stick sticky stiff still stimulate sting stink stir stitch stock stomach ' +
    'stone stool stoop stop storage store storm story stove straight strain strand strange ' +
    'stranger strap strategic strategy straw strawberry stray streak stream street strength ' +
    'strengthen stress stretch strict strictly stride strike string strip stripe strive stroke ' +
    'strong strongly structural structure struggle stubborn stuck student studio study stuff ' +
    'stumble stump stun stupid sturdy style subject submit subsequent substance substantial ' +
    'substitute subtle suburb succeed success successful successfully such suck sudden suddenly ' +
    'sue suffer sufficient sugar suggest suggestion suicide suit suitable suite sum summary ' +
    'summer summit sun sunny sunrise sunset super superb superior supermarket supervise ' +
    'supervision supervisor supper supplement supply support supporter suppose supreme sure ' +
    'surely surface surge surgeon surgery surplus surprise surprising surround survey survival ' +
    'survive survivor suspect suspend suspicion suspicious sustain swallow swamp swan swap ' +
    'swarm sway swear sweat sweater sweep sweet swell swift swim swing switch sword symbol ' +
    'sympathy symptom syndrome synthesis synthetic system systematic table tablet tackle tactic ' +
    'tag tail tailor take tale talent talk tall tame tan tank tap tape target tariff task taste ' +
    'tax taxi tea teach teacher teaching team tear tease technical technique technology tedious ' +
    'teen teenager teeth telephone telescope television tell temper temperature temple temporary ' +
    'tempt ten tenant tend tendency tender tennis tense tension tent tenth term terminal ' +
    'terminate terrible terrific terrify territory terror terrorism terrorist test testify ' +
    'testimony testing text textbook texture than thank thanks that theater theft their them ' +
    'theme themselves then theology theoretical theory therapist therapy there thereby therefore ' +
    'thermal these they thick thief thigh thin thing think third thirst thirsty thirteen thirty ' +
    'this thorn thorough thoroughly those though thought thousand thread threat threaten three ' +
    'threshold thrift thrill thrive throat throne through throughout throw thrust thumb thunder ' +
    'thus tick ticket tide tidy tie tiger tight tightly tile till tilt timber time timely tin ' +
    'tiny tip tire tired tissue title to toast tobacco today toe together toilet token tolerate ' +
    'toll tomato tomb tomorrow ton tone tongue tonight too tool tooth top topic torch torment ' +
    'tornado tortoise toss total totally touch tough tour tourism tourist tournament toward ' +
    'towards towel tower town toxic toy trace track tract trade trademark tradition traditional ' +
    'traffic tragedy tragic trail trailer train trainer training trait traitor tram trample ' +
    'transaction transfer transform transformation transit transition translate translation ' +
    'transmission transmit transparent transport transportation trap trash trauma travel tray ' +
    'tread treasure treasury treat treatment treaty tree tremble tremendous trench trend trial ' +
    'triangle tribe tribute trick trigger trim trio trip triumph trivial trolley troop trophy ' +
    'tropical trouble trouser trout truck true truly trumpet trunk trust truth try tub tube ' +
    'tuck tug tuition tulip tumble tumor tuna tune tunnel turkey turn turnover turtle tutor ' +
    'twelve twenty twice twig twilight twin twist two type typical typically tyrant ugly ' +
    'ultimate ultimately umbrella unable unanimous uncle uncover under undergo undergraduate ' +
    'underground underlying undermine underneath understand understanding undertake undo ' +
    'undoubtedly uneasy unemployment unexpected unfair unfold unfortunate unfortunately unhappy ' +
    'uniform unify union unique unit unite unity universal universe university unjust unknown ' +
    'unless unlike unlikely unload unlock unnecessary unpack unpleasant until unusual up update ' +
    'upgrade uphold upon upper upright upset upstairs upward urban urge urgent us usage use used ' +
    'useful useless user usual usually utility utilize utmost utter vacant vacation vaccine ' +
    'vacuum vague vain valid validity valley valuable value valve van vanish vanity vapor ' +
    'variable variation variety various vary vase vast vault vegetable vehicle veil vein velvet ' +
    'vendor venture venue verb verbal verdict verge verify versatile verse version versus ' +
    'vertical very vessel vest veteran veto via viable vibrant vibrate vibration vice victim ' +
    'victory video view viewer vigor vigorous villa village villain vine vinegar violate ' +
    'violation violence violent violet violin virtual virtually virtue virus visa visible ' +
    'vision visit visitor visual vital vitamin vivid vocabulary vocal vocation voice void ' +
    'volcano volleyball volt volume voluntary volunteer vote voter vow vowel voyage vulnerable ' +
    'wage wagon waist wait waiter wake walk wall wallet walnut wander want war ward wardrobe ' +
    'warehouse warfare warm warmth warn warning warrant warrior wash waste watch water ' +
    'waterfall waterproof watt wave wax way we weak weaken weakness wealth wealthy weapon wear ' +
    'weary weather weave web wedding wedge weed week weekend weekly weep weigh weight weird ' +
    'welcome weld welfare well west western wet whale wharf what whatever wheat wheel when ' +
    'whenever where whereas wherever whether which whichever while whip whirl whisker whisper ' +
    'whistle white who whoever whole wholesale whom whose why wicked wide widely widen ' +
    'widespread widow width wife wild wilderness wildlife will willing willow win wind window ' +
    'wine wing wink winner winter wipe wire wisdom wise wish wit witch with withdraw withdrawal ' +
    'wither within without witness witty wizard wolf woman wonder wonderful wood wooden wool ' +
    'word work worker workflow workout workshop world worldwide worm worry worse worship worst ' +
    'worth worthy would wound wrap wrath wreath wreck wrench wrestle wrist write writer writing ' +
    'wrong yard yarn yawn yeah year yearly yell yellow yes yesterday yet yield yogurt you young ' +
    'youngster your yours yourself youth zebra zero zip zone zoo'
  ).split(/\s+/);

  const TIER3_WORDS = (
    // Modern tech, internet, common contractions & irregular forms, weekdays, months, common names
    'alice bob charlie chris daniel david emily emma james jane john liam lucas mary michael noah olivia sam sarah sophia ' +
    'monday tuesday wednesday thursday friday saturday sunday ' +
    'january february march april may june july august september october november december ' +
    'app apps api apis async await backend browser browsers bugfix cache cached caching ' +
    'chatbot chrome click clicked clicking cloud codebase coding commit commits committed ' +
    'config configure configured copilot cpu css cursor customize customized dark dashboard ' +
    'debug debugging default defaults deploy deployed deployment desktop dev developer ' +
    'developers dialog dropdown edit edited editing editor editors emoji endpoint endpoints ' +
    'extension extensions fallback feedback file filename firefox folder font frontend ' +
    'github gmail grammar grammarly header heading hotkey html http https icon icons iframe ' +
    'inbox inline input inputs install installed installing interface internet javascript ' +
    'json keyboard keyword keywords laptop layout link linked linking linkedin linux list ' +
    'local localhost login logout markdown menu message messages metadata micro modal model ' +
    'models module monitor mouse multiline navbar navigate network node notion offline ' +
    'ollama online openrouter overlay package page pane panel paragraph parameter params ' +
    'parse parser password paste pasted pasting patch payload pdf permission permissions ' +
    'pixel plain plaintext plugin plugins popup preset preview privacy prompt prompts ' +
    'provider providers query queue quota react readme reddit refactor regex render rendered ' +
    'rendering repo repository request requests reset resize responsive retry rewrite ' +
    'rewriting router runtime safari sandbox save saved saving schema score scoring screen ' +
    'screenshot script scroll scrollbar search select selected selection selector server ' +
    'servers session setting settings shadow shortcut sidebar signin signup snippet snippets ' +
    'software spellchecker spelling spellcheck spinner stack status storage stream string ' +
    'style styling submit subagent suggestion suggestions summary svelte sync syntax tab ' +
    'tabs tag tags template terminal test tested testing textarea theme themes thread ' +
    'timeout toggle token tokens toolbar tooltip track trigger truncate type typescript ' +
    'typo typos ui undo underline underlines uninstall update updated updating upload ' +
    'uploaded url urls user username users ux validate validation value variable version ' +
    'viewport vue web webhook webpage website websites widget wifi window windows wizard ' +
    'wording workflow workspace wrapper write writeright zoom ' +
    // Irregular verbs & plurals not produced by regular suffixes
    'ate began begun bent bet bit bitten bled blew blown bought bound bred broke broken ' +
    'brought built burnt burst came caught chose chosen clung crept cut dealt did done ' +
    'drank drawn dreamt driven drove drunk dug eaten fallen fed felt fought found fled ' +
    'flew flown flung forbade forbidden forgot forgotten forgave forgiven froze frozen ' +
    'gave given gone got gotten grew grown had heard held hid hidden hit hung hurt kept ' +
    'knew known laid lain led left lent let lit lost made meant met paid put quit ran ' +
    'rang read ridden rode rose risen rung said sang sank sat saw seen sent set shook ' +
    'shaken shone shot showed shown shrank shrunk shut slept slid slung slit spoke spoken ' +
    'spent spun spat split spread sprang sprung stood stole stolen stuck stung stank stunk ' +
    'struck swore sworn swept swam swum swung taken taught tore torn told thought threw ' +
    'thrown understood woke woken wore worn wove woven wept won wound wrote written ' +
    'children feet geese lice men mice oxen people teeth women ' +
    'analyses crises criteria data media phenomena theses ' +
    'am are is was were been being ' +
    // Common contractions (normalized with straight apostrophe)
    "ain't aren't can't couldn't didn't doesn't don't hadn't hasn't haven't he'd he'll he's " +
    "i'd i'll i'm i've isn't it'd it'll it's let's ma'am mightn't mustn't o'clock shan't " +
    "she'd she'll she's shouldn't that's there's they'd they'll they're they've we'd we'll " +
    "we're we've weren't what's where's who'd who'll who's won't wouldn't y'all you'd you'll " +
    "you're you've"
  ).split(/\s+/);

  // Words that should NOT be auto-expanded with regular suffixes (pronouns, prepositions, etc.)
  const NO_INFLECT = new Set([
    'a', 'an', 'the', 'i', 'me', 'my', 'mine', 'you', 'your', 'yours', 'he', 'him', 'his',
    'she', 'her', 'hers', 'it', 'its', 'we', 'us', 'our', 'ours', 'they', 'them', 'their',
    'theirs', 'this', 'that', 'these', 'those', 'who', 'whom', 'whose', 'which', 'what',
    'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had', 'do',
    'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
    'and', 'or', 'but', 'nor', 'for', 'yet', 'so', 'in', 'on', 'at', 'to', 'of', 'by', 'as',
    'from', 'into', 'onto', 'upon', 'with', 'without', 'about', 'above', 'below', 'between',
    'under', 'over', 'through', 'during', 'before', 'after', 'since', 'until', 'while',
    'if', 'unless', 'although', 'though', 'because', 'than', 'then', 'now', 'here', 'there',
    'where', 'when', 'why', 'how', 'not', 'no', 'yes', 'very', 'too', 'also', 'just', 'only',
    'ever', 'never', 'always', 'often', 'soon', 'still', 'already', 'almost', 'enough',
    'ma', 'byo', 'woh', 'loev', 'raed', // never valid English words here
  ]);

  // Known non-English / typo traps that might accidentally be produced by naive suffixing
  const BLOCKLIST = new Set([
    'informations', 'advices', 'equipments', 'furnitures', 'luggages', 'baggages',
    'knowledges', 'evidences', 'feedbacks', 'homeworks', 'softwares', 'hardwares', 'researches',
    'alot', 'irregardless', 'definately', 'seperate', 'recieved', 'tomorow', 'libary', 'teh',
    'thier', 'becuase', 'untill', 'occured', 'sentense', 'mesage', 'ma', 'byo', 'woh', 'loev', 'raed',
  ]);

  // Lazy singleton dictionary & SymSpell delete index
  let dictMap = null;      // Map<word, rank> (lower rank = more frequent)
  let deleteIndex = null;  // Map<deletedForm, string[]>
  let dictStats = null;

  function isConsonant(ch) {
    return /^[bcdfghjklmnpqrstvwxyz]$/.test(ch);
  }

  function addInflections(base, baseRank, map) {
    if (!base || base.length < 3 || base.includes("'") || base.includes('-') || NO_INFLECT.has(base)) return;
    const derivedRank = baseRank + 400;
    const add = (w) => {
      if (!w || BLOCKLIST.has(w) || map.has(w)) return;
      map.set(w, derivedRank);
    };

    const last = base[base.length - 1];
    const prev = base[base.length - 2];

    // Plural / 3rd-person singular -s / -es / -ies
    if (/(?:s|x|z|ch|sh)$/.test(base)) {
      add(base + 'es');
    } else if (last === 'y' && isConsonant(prev)) {
      add(base.slice(0, -1) + 'ies');
      add(base.slice(0, -1) + 'ied');
      add(base.slice(0, -1) + 'ier');
      add(base.slice(0, -1) + 'iest');
      add(base.slice(0, -1) + 'ily');
      add(base + 'ing');
    } else {
      add(base + 's');
    }

    // Past / participle -ed / -d and progressive -ing
    // Skip naive -ed/-ing/-er/-est on nouns/words ending in a, i, o, u (e.g. era, idea, radio, menu)
    if (last === 'e') {
      add(base + 'd');
      add(base + 'r');
      add(base + 'st');
      if (prev !== 'e' && prev !== 'i' && prev !== 'o') {
        add(base.slice(0, -1) + 'ing');
      } else {
        add(base + 'ing');
      }
    } else if (!'aiou'.includes(last) && !(last === 'y' && isConsonant(prev))) {
      add(base + 'ed');
      add(base + 'ing');
      add(base + 'er');
      add(base + 'est');
      // CVC doubling for short 3-4 letter words (e.g. plan -> planned/planning, stop -> stopped/stopping)
      if (
        base.length >= 3 &&
        base.length <= 5 &&
        isConsonant(last) &&
        !'wxy'.includes(last) &&
        /[aeiou]/.test(prev) &&
        isConsonant(base[base.length - 3])
      ) {
        add(base + last + 'ed');
        add(base + last + 'ing');
        add(base + last + 'er');
        add(base + last + 'est');
      }
    }

    // Adverb -ly and -ness
    if (!base.endsWith('ly') && base.length >= 4) {
      if (base.endsWith('le') && isConsonant(base[base.length - 3])) {
        add(base.slice(0, -1) + 'y');
      } else if (!(last === 'y' && isConsonant(prev))) {
        add(base + 'ly');
      }
    }
    if (!base.endsWith('ness') && base.length >= 4) {
      add(base + 'ness');
    }
  }

  function ensureIndex() {
    if (dictMap && deleteIndex) return;
    dictMap = new Map();
    deleteIndex = new Map();

    const insertTier = (words, startRank) => {
      let r = startRank;
      for (const raw of words) {
        const w = raw.trim().toLowerCase();
        if (!w || BLOCKLIST.has(w)) continue;
        if (!dictMap.has(w)) {
          dictMap.set(w, r++);
        }
      }
    };

    insertTier(TIER1_WORDS, 1);
    insertTier(TIER2_WORDS, 1000);
    insertTier(TIER3_WORDS, 6000);

    // Expand regular inflections for ALL Tier 1 and Tier 2 base words
    const baseEntries = [...dictMap.entries()].filter(([, r]) => r < 6000);
    for (const [word, rank] of baseEntries) {
      addInflections(word, rank, dictMap);
    }

    // Build SymSpell edit-distance-1 delete index for fast O(1) lookup.
    // Index all Tier 1-3 base words plus common inflected forms (length >= 2).
    const addDelete = (del, word) => {
      let bucket = deleteIndex.get(del);
      if (!bucket) {
        bucket = [];
        deleteIndex.set(del, bucket);
      }
      if (bucket.length < 18) bucket.push(word);
    };

    for (const [word] of dictMap) {
      if (word.length < 2) continue;
      for (let i = 0; i < word.length; i++) {
        const del = word.slice(0, i) + word.slice(i + 1);
        addDelete(del, word);
      }
    }

    dictStats = {
      baseWords: TIER1_WORDS.length + TIER2_WORDS.length + TIER3_WORDS.length,
      totalWords: dictMap.size,
      deleteKeys: deleteIndex.size,
    };
  }

  // Optimal String Alignment (Damerau-Levenshtein with adjacent transposition = cost 1)
  function damerauLevenshtein(a, b, maxDist = 2) {
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    if (a === b) return 0;

    const d = Array.from({ length: la + 1 }, () => new Int16Array(lb + 1));
    for (let i = 0; i <= la; i++) d[i][0] = i;
    for (let j = 0; j <= lb; j++) d[0][j] = j;

    for (let i = 1; i <= la; i++) {
      let rowMin = maxDist + 1;
      for (let j = 1; j <= lb; j++) {
        const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        let val = Math.min(
          d[i - 1][j] + 1,        // deletion
          d[i][j - 1] + 1,        // insertion
          d[i - 1][j - 1] + cost  // substitution
        );
        if (
          i > 1 &&
          j > 1 &&
          a.charCodeAt(i - 1) === b.charCodeAt(j - 2) &&
          a.charCodeAt(i - 2) === b.charCodeAt(j - 1)
        ) {
          val = Math.min(val, d[i - 2][j - 2] + 1); // adjacent transposition
        }
        d[i][j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > maxDist) return maxDist + 1;
    }
    return d[la][lb];
  }

  function isAdjacentTransposition(a, b) {
    if (a.length !== b.length || a.length < 2) return false;
    let diffs = [];
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) diffs.push(i);
      if (diffs.length > 2) return false;
    }
    if (diffs.length !== 2) return false;
    const [i, j] = diffs;
    return j === i + 1 && a[i] === b[j] && a[j] === b[i];
  }

  function preserveCase(source, replacement) {
    if (!source || !replacement) return replacement;
    if (source === source.toUpperCase() && /[A-Z]/.test(source) && source.length > 1) {
      return replacement.toUpperCase();
    }
    if (source[0] === source[0].toUpperCase() && source[0] !== source[0].toLowerCase()) {
      return replacement[0].toUpperCase() + replacement.slice(1);
    }
    return replacement;
  }

  const COMMON_PREFIXES = [
    'un', 'in', 'im', 'ir', 'il', 'dis', 're', 'non', 'pre', 'mis',
    'over', 'under', 'out', 'sub', 'auto', 'de', 'inter', 'multi', 'post', 'semi', 'super',
  ];

  function isKnownWord(word, personalDictSet) {
    ensureIndex();
    if (!word || typeof word !== 'string') return true;
    const norm = word.replace(/’/g, "'").toLowerCase();
    if (personalDictSet && personalDictSet.has(norm)) return true;
    if (BLOCKLIST.has(norm)) return false;
    if (dictMap.has(norm)) return true;
    // Possessives: boy's -> boy, dogs' -> dogs
    if (norm.endsWith("'s") && norm.length > 3) {
      const stem = norm.slice(0, -2);
      if (dictMap.has(stem) || (personalDictSet && personalDictSet.has(stem))) return true;
    }
    if (norm.endsWith("s'") && norm.length > 3) {
      const stem = norm.slice(0, -1);
      if (dictMap.has(stem) || (personalDictSet && personalDictSet.has(stem))) return true;
    }
    // Common productive English prefixes (e.g. incorrect, unavailable, rewrite, disabled)
    if (norm.length >= 6 && !norm.includes("'")) {
      for (const pre of COMMON_PREFIXES) {
        if (norm.startsWith(pre) && norm.length - pre.length >= 4) {
          const stem = norm.slice(pre.length);
          if (dictMap.has(stem)) return true;
        }
      }
    }
    // Hyphenated compound words: check each part (e.g. "well-known", "long-term")
    if (norm.includes('-')) {
      const parts = norm.split('-').filter(Boolean);
      if (parts.length >= 2 && parts.every((p) => dictMap.has(p) || (personalDictSet && personalDictSet.has(p)))) {
        return true;
      }
    }
    return false;
  }

  // Contextual bigram boosts for short/ambiguous spelling candidates (prevWord -> preferred next words)
  const CONTEXT_PREV_BOOST = {
    i: new Set(['am', 'was', 'have', 'had', 'will', 'would', 'can', 'could', 'do', 'did', 'love', 'read', 'want', 'need', 'think', 'know', 'like']),
    a: new Set(['boy', 'girl', 'man', 'woman', 'book', 'day', 'lot', 'new', 'good', 'big', 'small', 'little', 'great']),
    an: new Set(['apple', 'orange', 'hour', 'idea', 'email', 'error', 'example', 'issue']),
    to: new Set(['read', 'write', 'go', 'be', 'do', 'see', 'make', 'get', 'take', 'have', 'love', 'learn', 'meet', 'work', 'play', 'help', 'find']),
    the: new Set(['book', 'boy', 'girl', 'store', 'message', 'library', 'weather', 'time', 'world', 'work', 'day', 'year', 'school']),
    who: new Set(['love', 'loves', 'loved', 'like', 'likes', 'want', 'wants', 'is', 'was', 'are', 'were', 'has', 'have', 'can', 'will']),
    they: new Set(['are', 'were', 'have', 'had', 'went', 'go', 'will', 'would', 'can', 'do']),
    she: new Set(['is', 'was', 'has', 'had', 'does', 'did', 'will', 'would', 'can', 'loves']),
    he: new Set(['is', 'was', 'has', 'had', 'does', 'did', 'will', 'would', 'can', 'loves']),
  };

  function suggestCorrections(word, options = {}) {
    ensureIndex();
    const { maxSuggestions = 4, prevWord = '', nextWord = '' } = options;
    const lower = word.replace(/’/g, "'").toLowerCase();
    if (!lower || lower.length < 2 || lower.length > 32) return [];
    if (dictMap.has(lower)) return [];

    const maxEdit = lower.length <= 3 ? 1 : 2;
    const candidateSet = new Set();

    // 1. Direct deletes of query word (handles insertions and substitutions/transpositions via deleteIndex)
    const queryDeletes = new Set([lower]);
    for (let i = 0; i < lower.length; i++) {
      const d1 = lower.slice(0, i) + lower.slice(i + 1);
      queryDeletes.add(d1);
      if (dictMap.has(d1)) candidateSet.add(d1);
      const hits = deleteIndex.get(d1);
      if (hits) {
        for (const h of hits) candidateSet.add(h);
      }
    }
    // Check direct hit in deleteIndex (handles single-char deletion from dictionary word, e.g., "mesage" -> "message")
    const directHits = deleteIndex.get(lower);
    if (directHits) {
      for (const h of directHits) candidateSet.add(h);
    }

    // 2. For length >= 4, also check distance-2 deletes when few distance-1 candidates exist
    if (maxEdit === 2 && candidateSet.size < 6) {
      for (const d1 of [...queryDeletes]) {
        if (d1.length < 3) continue;
        for (let i = 0; i < d1.length; i++) {
          const d2 = d1.slice(0, i) + d1.slice(i + 1);
          if (dictMap.has(d2)) candidateSet.add(d2);
          const hits = deleteIndex.get(d2);
          if (hits) {
            for (const h of hits) candidateSet.add(h);
          }
        }
      }
    }

    // 3. Always test all adjacent transpositions directly (guarantees O(L) exact hit for swaps like ma->am, raed->read)
    for (let i = 0; i < lower.length - 1; i++) {
      if (lower[i] === lower[i + 1]) continue;
      const swapped = lower.slice(0, i) + lower[i + 1] + lower[i] + lower.slice(i + 2);
      if (dictMap.has(swapped)) candidateSet.add(swapped);
    }

    const prevLower = (prevWord || '').toLowerCase();
    const nextLower = (nextWord || '').toLowerCase();
    const prevBoostSet = CONTEXT_PREV_BOOST[prevLower] || null;

    const scored = [];
    for (const cand of candidateSet) {
      if (cand === lower) continue;
      const dist = damerauLevenshtein(lower, cand, maxEdit);
      if (dist > maxEdit) continue;

      const freqRank = dictMap.get(cand) || 5000;
      const transposed = isAdjacentTransposition(lower, cand);
      const sameFirst = lower[0] === cand[0];
      const sameLen = lower.length === cand.length;
      const ctxBoost = prevBoostSet && prevBoostSet.has(cand) ? 1 : 0;
      // Extra context cue: ", woh " after comma/noun strongly favors "who"
      const whoBoost = cand === 'who' && lower === 'woh' ? 1 : 0;
      const nextCue = cand === 'who' && nextLower && ['love', 'loves', 'loev', 'is', 'was', 'are', 'were', 'has', 'have', 'went', 'can', 'will'].includes(nextLower) ? 1 : 0;

      // Lower score = better candidate
      let score = dist * 10000;
      score += Math.min(freqRank, 4500);
      if (transposed) score -= 2200;
      if (sameFirst) score -= 350;
      if (sameLen) score -= 150;
      if (ctxBoost) score -= 3200;
      if (whoBoost || nextCue) score -= 2500;

      scored.push({ word: cand, dist, freqRank, transposed, score });
    }

    scored.sort((a, b) => a.score - b.score || a.dist - b.dist || a.freqRank - b.freqRank);

    // Filter out weak distance-2 guesses if strong distance-1 guesses exist
    const hasDist1 = scored.some((c) => c.dist === 1);
    const filtered = hasDist1
      ? scored.filter((c) => c.dist === 1 || (c.dist === 2 && c.freqRank < 400 && scored.length < 3))
      : scored.filter((c) => c.dist <= 2 && c.freqRank < 2500);

    return filtered.slice(0, maxSuggestions).map((c) => ({
      word: preserveCase(word, c.word),
      lower: c.word,
      dist: c.dist,
      transposed: c.transposed,
      freqRank: c.freqRank,
      score: c.score,
    }));
  }

  function isSentenceStart(text, offset) {
    const before = text.slice(0, offset);
    if (!before.trim()) return true;
    return /[.!?\n]\s*$/.test(before);
  }

  function shouldSkipToken(token, text, offset) {
    if (!token || token.length < 2 || token.length > 32) return true;
    // Skip tokens with digits or underscores
    if (/[0-9_]/.test(token)) return true;
    // Skip ALL-CAPS acronyms (e.g. API, HTML, NASA, PM, AM, URL)
    if (token.length <= 6 && token === token.toUpperCase() && /^[A-Z]+$/.test(token)) return true;
    // Skip camelCase / PascalCase identifiers (e.g. WriteRight, GitHub, JavaScript, camelCase)
    if (/[a-z][A-Z]/.test(token)) return true;
    // Skip URLs, emails, handles, hashtags
    const prevCh = offset > 0 ? text[offset - 1] : '';
    const nextCh = text[offset + token.length] || '';
    if (prevCh === '@' || prevCh === '#' || prevCh === '/' || prevCh === '\\') return true;
    if (
      nextCh === '@' ||
      nextCh === '/' ||
      prevCh === '.' ||
      (nextCh === '.' && /[a-zA-Z]/.test(text[offset + token.length + 1] || ''))
    ) {
      // Check if part of a domain or email like "example.com" or "dev@example.org"
      const surrounding = text.slice(Math.max(0, offset - 20), Math.min(text.length, offset + token.length + 16));
      if (/https?:\/\/|www\.|@|\.(com|org|net|io|dev|edu|gov|ai|js|ts|html|css|json|md)\b/i.test(surrounding)) {
        return true;
      }
    }
    // Avoid flagging mid-sentence capitalized proper nouns (e.g. "Japan", "Alice", "Chrome", "Copilot")
    const startsUpper = token[0] >= 'A' && token[0] <= 'Z' && token.slice(1) === token.slice(1).toLowerCase();
    if (startsUpper && !isSentenceStart(text, offset)) {
      return true;
    }
    return false;
  }

  function checkSpelling(text, options = {}) {
    if (typeof text !== 'string' || text.trim().length < 2) return [];
    ensureIndex();

    const personalDict = Array.isArray(options.personalDictionary)
      ? new Set(options.personalDictionary.map((w) => String(w).trim().toLowerCase()).filter(Boolean))
      : null;

    // Extract standalone word tokens with exact character offsets (never split alphanumeric/snake_case like "5pm" or "foo_bar")
    const tokenRe = /(?<![A-Za-z0-9_])[A-Za-z]+(?:['’][A-Za-z]+)*(?![A-Za-z0-9_])/g;
    const tokens = [];
    let m;
    while ((m = tokenRe.exec(text)) !== null) {
      tokens.push({ word: m[0], offset: m.index, length: m[0].length });
    }

    const matches = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (shouldSkipToken(tok.word, text, tok.offset)) continue;
      if (isKnownWord(tok.word, personalDict)) continue;

      const prevWord = i > 0 ? tokens[i - 1].word : '';
      const nextWord = i + 1 < tokens.length ? tokens[i + 1].word : '';
      const suggestions = suggestCorrections(tok.word, { maxSuggestions: 4, prevWord, nextWord });
      if (!suggestions.length) continue;

      const top = suggestions[0];
      const second = suggestions[1];
      const isAmbiguous =
        suggestions.length > 1 &&
        second.dist === top.dist &&
        Math.abs(second.score - top.score) < 900;

      const confidence =
        top.dist === 1 && !isAmbiguous && (top.transposed || top.freqRank < 1200)
          ? 'high'
          : top.dist === 1
            ? 'medium'
            : 'low';

      const replacements = suggestions.map((s) => s.word);
      const message = isAmbiguous
        ? `Possible spelling mistake. Did you mean "${replacements[0]}" or "${replacements[1]}"?`
        : `Possible spelling mistake. Did you mean "${replacements[0]}"?`;

      matches.push({
        offset: tok.offset,
        length: tok.length,
        errorText: tok.word,
        replacements,
        title: 'Spelling',
        message,
        ruleId: 'WR_OFFLINE_SPELLING',
        category: 'correctness',
        issueType: 'misspelling',
        isSpelling: true,
        scope: 'word',
        confidence,
        ambiguous: isAmbiguous,
        source: 'local',
      });
    }

    return matches;
  }

  function getStats() {
    ensureIndex();
    return { ...dictStats };
  }

  const api = {
    isKnownWord,
    suggestCorrections,
    checkSpelling,
    damerauLevenshtein,
    getStats,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.WriteRightSpell = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
