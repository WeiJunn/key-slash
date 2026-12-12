/**
 * 标准汉语拼音单音节（声母 + 韵母）盲打词库
 *
 * 完整覆盖现代汉语普通话全部合法拼音单音节（ü 按主流输入法映射为 v），
 * 过滤单字母 a/o/e，保留全部 2~6 字母真实声韵母组合，节奏统一、无生造拼词。
 */

const STANDARD_PINYIN_SYLLABLES: readonly string[] = [
  // 零声母
  'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'er',
  // b
  'ba', 'bo', 'bi', 'bu', 'bai', 'bei', 'bao', 'ban', 'ben', 'bang', 'beng',
  'bie', 'biao', 'bian', 'bin', 'bing',
  // p
  'pa', 'po', 'pi', 'pu', 'pai', 'pei', 'pao', 'pou', 'pan', 'pen', 'pang', 'peng',
  'pie', 'piao', 'pian', 'pin', 'ping',
  // m
  'ma', 'mo', 'me', 'mi', 'mu', 'mai', 'mei', 'mao', 'mou', 'man', 'men', 'mang', 'meng',
  'mie', 'miao', 'miu', 'mian', 'min', 'ming',
  // f
  'fa', 'fo', 'fu', 'fei', 'fou', 'fan', 'fen', 'fang', 'feng',
  // d
  'da', 'de', 'di', 'du', 'dai', 'dei', 'dao', 'dou', 'dan', 'den', 'dang', 'deng', 'dong',
  'dia', 'die', 'diao', 'diu', 'dian', 'ding', 'duo', 'dui', 'duan', 'dun',
  // t
  'ta', 'te', 'ti', 'tu', 'tai', 'tao', 'tou', 'tan', 'tang', 'teng', 'tong',
  'tie', 'tiao', 'tian', 'ting', 'tuo', 'tui', 'tuan', 'tun',
  // n
  'na', 'ne', 'ni', 'nu', 'nv', 'nai', 'nei', 'nao', 'nou', 'nan', 'nen', 'nang', 'neng', 'nong',
  'nie', 'niao', 'niu', 'nian', 'nin', 'niang', 'ning', 'nuo', 'nuan', 'nve',
  // l
  'la', 'lo', 'le', 'li', 'lu', 'lv', 'lai', 'lei', 'lao', 'lou', 'lan', 'lang', 'leng', 'long',
  'lia', 'lie', 'liao', 'liu', 'lian', 'lin', 'liang', 'ling', 'luo', 'luan', 'lun', 'lve',
  // g
  'ga', 'ge', 'gu', 'gai', 'gei', 'gao', 'gou', 'gan', 'gen', 'gang', 'geng', 'gong',
  'gua', 'guo', 'guai', 'gui', 'guan', 'gun', 'guang',
  // k
  'ka', 'ke', 'ku', 'kai', 'kei', 'kao', 'kou', 'kan', 'ken', 'kang', 'keng', 'kong',
  'kua', 'kuo', 'kuai', 'kui', 'kuan', 'kun', 'kuang',
  // h
  'ha', 'he', 'hu', 'hai', 'hei', 'hao', 'hou', 'han', 'hen', 'hang', 'heng', 'hong',
  'hua', 'huo', 'huai', 'hui', 'huan', 'hun', 'huang',
  // j
  'ji', 'ju', 'jia', 'jie', 'jiao', 'jiu', 'jian', 'jin', 'jiang', 'jing', 'jiong',
  'jue', 'juan', 'jun',
  // q
  'qi', 'qu', 'qia', 'qie', 'qiao', 'qiu', 'qian', 'qin', 'qiang', 'qing', 'qiong',
  'que', 'quan', 'qun',
  // x
  'xi', 'xu', 'xia', 'xie', 'xiao', 'xiu', 'xian', 'xin', 'xiang', 'xing', 'xiong',
  'xue', 'xuan', 'xun',
  // zh
  'zha', 'zhe', 'zhi', 'zhu', 'zhai', 'zhei', 'zhao', 'zhou', 'zhan', 'zhen', 'zhang', 'zheng', 'zhong',
  'zhua', 'zhuo', 'zhuai', 'zhui', 'zhuan', 'zhun', 'zhuang',
  // ch
  'cha', 'che', 'chi', 'chu', 'chai', 'chao', 'chou', 'chan', 'chen', 'chang', 'cheng', 'chong',
  'chua', 'chuo', 'chuai', 'chui', 'chuan', 'chun', 'chuang',
  // sh
  'sha', 'she', 'shi', 'shu', 'shai', 'shei', 'shao', 'shou', 'shan', 'shen', 'shang', 'sheng',
  'shua', 'shuo', 'shuai', 'shui', 'shuan', 'shun', 'shuang',
  // r
  're', 'ri', 'ru', 'rao', 'rou', 'ran', 'ren', 'rang', 'reng', 'rong',
  'ruo', 'rui', 'ruan', 'run',
  // z
  'za', 'ze', 'zi', 'zu', 'zai', 'zei', 'zao', 'zou', 'zan', 'zen', 'zang', 'zeng', 'zong',
  'zuo', 'zui', 'zuan', 'zun',
  // c
  'ca', 'ce', 'ci', 'cu', 'cai', 'cao', 'cou', 'can', 'cen', 'cang', 'ceng', 'cong',
  'cuo', 'cui', 'cuan', 'cun',
  // s
  'sa', 'se', 'si', 'su', 'sai', 'sao', 'sou', 'san', 'sen', 'sang', 'seng', 'song',
  'suo', 'sui', 'suan', 'sun',
  // y
  'ya', 'yo', 'ye', 'yi', 'yu', 'yai', 'yao', 'you', 'yan', 'yin', 'yang', 'ying', 'yong',
  'yue', 'yuan', 'yun',
  // w
  'wa', 'wo', 'wu', 'wai', 'wei', 'wan', 'wen', 'wang', 'weng',
];

/** 清理去重后的标准汉语拼音单音节词库（约 405 个） */
export const PINYIN_WORD_LIST: string[] = Array.from(
  new Set(STANDARD_PINYIN_SYLLABLES.filter((w) => /^[a-z]{2,6}$/.test(w)))
);
