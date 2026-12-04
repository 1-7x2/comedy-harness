// Hidden plugins: word tables for languages other than English.
// SLANG: chat shorthand, laughter and number puns, one per line: lang | written | what it means.
//   Number puns are wordplay too: Chinese 520 sounds like 我爱你 "I love you", Korean 8282 like 빨리빨리 "hurry".
//   "any" entries are understood in every language.
// ALIASES: names of AI and tech products written in other languages (通义千问 = Qwen, 谷歌 = Google).
// DOUBLE_INTL: words jokes use for two meanings, per language (for explaining jokes in that language).
// All facts here are common internet knowledge; the explanations are written for this app.

export const SLANG = `
any | wkwk | laughing (Indonesian "wkwk", like "lol")
any | wkwkwk | laughing hard (Indonesian)
any | awokwok | laughing (a playful Indonesian spelling of "wkwk")
any | jajaja | laughing (Spanish "ha ha ha")
any | kkkk | laughing (Brazilian Portuguese "ha ha")
any | mdr | laughing (French "mort de rire", dying of laughter)
any | ptdr | laughing hard (French "pété de rire")
any | ㅋㅋ | laughing (Korean "kk", like "lol")
any | ㅋㅋㅋ | laughing hard (Korean)
any | ㅎㅎ | soft laughing (Korean "hehe")
any | ㅠㅠ | crying (Korean, tears)
any | 哈哈 | laughing (Chinese "haha")
any | 笑死 | dying of laughter (Chinese)
any | 草 | laughing (Japanese internet slang: "www" looks like grass, 草)
any | ワロタ | laughed (Japanese internet slang)
any | ахах | laughing (Russian)
any | хаха | laughing (Russian)
id | wk | laughing
id | xixixi | giggling
id | anjay | wow / whoa (mild exclamation)
id | mager | "malas gerak": too lazy to move
id | baper | "bawa perasaan": taking things too personally
id | gabut | bored, nothing to do
id | santuy | "santai": relaxed (playful spelling)
id | kuy | "yuk" (let's go!) written backwards
id | sabi | "bisa" (can) written backwards
id | ngab | "bang" (bro) written backwards
id | gpp | "gak apa-apa": no problem / it's okay
id | bgt | "banget": very
id | gk | "gak": no / not
id | yg | "yang": that / which
id | tp | "tapi": but
id | krn | "karena": because
id | dgn | "dengan": with
id | kmu | "kamu": you
id | receh | cheap: "jokes receh" are corny jokes
id | garing | lame, not funny (literally "crispy-dry")
id | gombal | a cheesy flirting line
id | jomblo | single (not dating)
es | jaja | laughing
es | jeje | giggling
es | xq | "porque" / "por qué": because / why
es | pq | "porque" / "por qué": because / why
es | tqm | "te quiero mucho": love you lots
es | ntp | "no te preocupes": don't worry
es | salu2 | "saludos": regards (2 = "dos")
es | tmb | "también": also
es | bn | "bien": well / good
pt | kkk | laughing
pt | rsrs | laughing ("risos")
pt | vc | "você": you
pt | vcs | "vocês": you all
pt | tb | "também": also
pt | tbm | "também": also
pt | pq | "porque" / "por que": because / why
pt | blz | "beleza": cool / okay
pt | naum | "não": no
pt | fds | "fim de semana": weekend
pt | vlw | "valeu": thanks
pt | mds | "meu Deus": my God
pt | 9dade | "novidade": news (9 = "nove")
fr | slt | "salut": hi
fr | bjr | "bonjour": hello
fr | stp | "s'il te plaît": please
fr | svp | "s'il vous plaît": please
fr | jsp | "je sais pas": I don't know
fr | jpp | "j'en peux plus": I can't anymore (laughing too hard)
fr | tkt | "t'inquiète": don't worry
fr | pk | "pourquoi": why
fr | koi | "quoi": what
fr | keske | "qu'est-ce que": what
fr | jtm | "je t'aime": I love you
fr | osef | "on s'en fout": who cares
fr | a+ | "à plus": see you
fr | 2m1 | "demain": tomorrow (deux-m-un, said out loud)
de | n8 | "Nacht": night (8 = "acht")
de | gn8 | "gute Nacht": good night
de | 8ung | "Achtung": attention
de | hdl | "hab dich lieb": love you
de | lg | "liebe Grüße": kind regards
de | kp | "kein Plan": no idea
de | vllt | "vielleicht": maybe
it | xké | "perché": why / because ("x" reads "per")
it | xche | "perché": why / because
it | cmq | "comunque": anyway
it | tvb | "ti voglio bene": love you
it | ahah | laughing
ru | лол | laughing (LOL)
ru | кек | laughing ("kek")
ru | ору | I'm screaming (laughing)
ru | спс | "спасибо": thanks
ru | пж | "пожалуйста": please
ru | прив | "привет": hi
ru | имхо | IMHO, in my humble opinion
ja | www | laughing (each w is for 笑 "warai")
ja | ｗｗｗ | laughing (each w is for 笑 "warai")
ja | 乙 | "otsu": thanks for your work / good job
ja | 4649 | "yoroshiku" (nice to meet you / please): yo-ro-shi-ku said as 4-6-4-9
ja | 39 | "sankyū": thank you (3 = san, 9 = kyū)
ja | 8181 | "bai bai": bye-bye (8 = ba, 1 = i)
ko | ㅇㅇ | "응응": yeah yeah
ko | ㄱㅅ | "감사": thanks
ko | ㅈㅅ | "죄송": sorry
ko | ㅇㅈ | "인정": agreed, true
ko | ㄹㅇ | "리얼": for real
ko | ㅊㅋ | "축하": congrats
ko | ㅂㅂ | "바이바이": bye-bye
ko | 8282 | "빨리빨리" (hurry, hurry): pal-i pal-i said as 8-2-8-2
ko | 1004 | "천사" (angel): cheon-sa, a thousand and four
zh | 520 | "我爱你" (I love you): wǔ èr líng sounds like wǒ ài nǐ
zh | 1314 | "一生一世" (for my whole life)
zh | 5201314 | "I love you for my whole life"
zh | 88 | "拜拜" (bye-bye): bā bā
zh | 886 | "拜拜了" (bye now)
zh | 666 | "awesome, so skillful" (六六六 sounds like 溜, smooth)
zh | 233 | laughing (from forum emoticon no. 233)
zh | 555 | crying (wǔ wǔ wǔ sounds like 呜呜呜, sobbing)
zh | 250 | "二百五": a fool
zh | yyds | "永远的神": forever a god, the greatest
zh | xswl | "笑死我了": I'm dying of laughter
zh | u1s1 | "有一说一": to be fair
zh | 鸭梨 | "压力" (stress): "duck pear" sounds like yālì
zh | 鸭梨山大 | "压力山大": stress as big as a mountain (and it sounds like Alexander)
zh | 蓝瘦香菇 | "难受想哭": I feel awful and want to cry
zh | 神马 | "什么": what (literally "god horse")
zh | 有木有 | "有没有": is there or not
zh | 童鞋 | "同学": classmate (literally "children's shoes")
zh | 杯具 | "悲剧": a tragedy (literally "cups")
zh | 洗具 | "喜剧": a comedy (literally "washing things")
zh | 围脖 | "微博": Weibo (literally "scarf")
zh | 肿么 | "怎么": how / what's up
zh | 酱紫 | "这样子": like this
zh | 炒鸡 | "超级": super (literally "fried chicken")
zh | 稀饭 | "喜欢": to like (literally "porridge")
zh | 蜀黍 | "叔叔": uncle (literally "sorghum")
th | 555 | laughing (5 is "ha" in Thai, so 555 = "hahaha")
th | 5555 | laughing hard (Thai "hahaha")
en | gr8 | "great"
en | l8r | "later"
en | b4 | "before"
en | 2day | "today"
en | 2nite | "tonight"
en | 4ever | "forever"
en | w8 | "wait"
en | m8 | "mate"
en | sk8 | "skate"
en | h8 | "hate"
en | str8 | "straight"
en | 143 | "I love you" (1, 4 and 3 letters)
en | 1337 | "leet" (elite), hacker talk
`;

// Names of AI and tech products in other languages.
export const ALIASES = `
zh | 通义千问 | Qwen (Alibaba's AI)
zh | 千问 | Qwen (Alibaba's AI)
zh | 深度求索 | DeepSeek
zh | 文心一言 | ERNIE Bot (Baidu's chatbot)
zh | 豆包 | Doubao (ByteDance's chatbot)
zh | 智谱清言 | ChatGLM (Zhipu AI's chatbot)
zh | 智谱 | Zhipu AI
zh | 月之暗面 | Moonshot AI (maker of Kimi)
zh | 元宝 | Yuanbao (Tencent's chatbot)
zh | 混元 | Hunyuan (Tencent's AI model)
zh | 讯飞星火 | iFlytek Spark
zh | 谷歌 | Google
zh | 微软 | Microsoft
zh | 英伟达 | Nvidia
zh | 脸书 | Facebook
zh | 推特 | Twitter
zh | 油管 | YouTube (slang: "oil pipe", You-tube)
zh | 抖音 | Douyin (TikTok's Chinese app)
zh | 必应 | Bing
zh | 羊驼 | Llama (Meta's AI model; literally "alpaca/llama")
zh | 哔哩哔哩 | Bilibili
zh | 小红书 | Xiaohongshu (RedNote)
zh | 微信 | WeChat
ja | 生成AI | generative AI
ko | 챗GPT | ChatGPT
`;

// Words with two meanings that jokes in other languages play on: lang | word | meaning one / meaning two.
export const DOUBLE_INTL = `
id | tenggelam | to sink, drown / (the sun) to set
id | tahu | tofu / to know
id | bisa | can, able / venom
id | kali | times (2 kali) / river
id | apel | apple / roll call
id | kol | cabbage / sounds like English "cold"
id | garing | crispy / a joke that falls flat
id | jomblo | single (not dating)
id | kepala | head / boss (kepala sekolah = headmaster)
es | nada | nothing / (it) swims
es | corriente | electric current / going along with someone (seguir la corriente)
es | luz | light / the name Luz
es | sincero | sincere / "sin cero" (without a zero)
es | vela | candle / sail
es | banco | bank / bench
es | gato | cat / car jack
es | llama | llama / flame / (he or she) calls
es | pila | battery / pile / sink
es | mango | mango / handle
es | carta | letter / playing card / menu
es | cola | tail / queue / glue
es | papa | potato / pope
es | muñeca | doll / wrist
pt | manga | sleeve / mango
pt | pena | feather / pity
pt | banco | bank / bench
pt | vela | candle / sail
pt | cara | face / guy / expensive
pt | pilha | battery / pile
pt | réptil | reptile / sounds like "repetiu" (failed the school year)
fr | ver | worm / sounds like "verre" (glass), "vert" (green), "vers" (towards)
fr | mer | sea / sounds like "mère" (mother) and "maire" (mayor)
fr | sans | without / sounds like "cent" (hundred) and "sang" (blood)
fr | vin | wine / sounds like "vingt" (twenty)
fr | voler | to fly / to steal
fr | louer | to rent / to praise
fr | avocat | avocado / lawyer
fr | glace | ice cream / mirror / ice
fr | livre | book / pound
fr | temps | time / weather
fr | aïe | ouch / sounds like "ail" (garlic)
de | treffen | to meet / to hit (a target)
de | bank | bench / bank
de | schloss | castle / lock
de | kiefer | jaw / pine tree
de | strauß | ostrich / bouquet
de | leiter | ladder / leader
de | mutter | mother / nut (for a bolt)
de | birne | pear / light bulb
de | kater | tomcat / hangover
de | hahn | rooster / tap
it | riso | rice / laughter
it | pesca | peach / fishing
it | corrente | electric current / chain / up to date (al corrente)
it | porta | door / (he or she) carries
it | fine | end / fine, thin
ru | лук | onion / bow (for arrows)
ru | ключ | key / spring of water
ru | коса | braid / scythe / sandbar
ru | мир | world / peace
ru | ручка | pen / handle
ru | замок | castle / lock (the stress changes)
ja | はし | 橋 bridge / 箸 chopsticks / 端 edge
ja | かみ | 紙 paper / 髪 hair / 神 god
ja | あめ | 雨 rain / 飴 candy
ja | はな | 花 flower / 鼻 nose
ja | くも | 雲 cloud / 蜘蛛 spider
ja | かえる | 蛙 frog / 帰る to go home
ja | いるか | イルカ dolphin / いるか "is it there?"
ja | ふとん | 布団 futon / sounds like 吹っ飛んだ "blew away"
ko | 배 | pear / ship / stomach
ko | 눈 | eye / snow
ko | 말 | horse / words, speech
ko | 밤 | night / chestnut
ko | 차 | car / tea
ko | 임금 | king / wage
ko | 다리 | leg / bridge
ko | 사과 | apple / apology
zh | 鱼 | fish (yú) / sounds like 余 (surplus): 年年有鱼 = abundance every year
zh | 福 | fortune; hung upside down (倒) it "arrives" (到), both dào
zh | 苹果 | apple (píngguǒ) / sounds like 平安 (safe and sound)
zh | 钟 | clock (zhōng) / sounds like 终 (the end), so clocks are not given as gifts
zh | 四 | four (sì) / sounds like 死 (death)
zh | 八 | eight (bā) / sounds like 发 (to prosper)
zh | 梨 | pear (lí) / sounds like 离 (to part)
zh | 狡猾 | cunning (jiǎohuá) / sounds like 脚滑 (slippery feet)
zh | 考 | to test (kǎo) / sounds like 烤 (to roast)
`;
