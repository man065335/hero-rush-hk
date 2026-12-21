// 簡體轉繁體（用 OpenCC 字典，scripts/vendor）。
// 用「tw」字形：衛、鉤、脫，同 One Piece／高達官方繁中一致（「hk」會變衞、鈎、脱）。
import { Converter } from './vendor/opencc-cn2t.mjs';

const convert = Converter({ from: 'cn', to: 'tw' });

// 「回合中」會被字典當成「合中」轉做「回閤中」，所以先遮住「回合」；「金并」（Kingpin）應該係「金併」
export const toHant = (s) => (s ? convert(s.replaceAll('回合', '\uE000').replaceAll('金并', '金併')).replaceAll('\uE000', '回合') : s);

// 繁中資料入面偶然混入簡體：只轉有明顯簡體字嘅，避免改錯本身正確嘅繁體（例如「里歐」）
export const fixHant = (s) => (s && /[达罗称选战场这]/.test(s) ? toHant(s) : s);
