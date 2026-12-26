'use strict';
// 電腦對手喺背景行，畫面唔會窒。做嘅嘢喺 ai.js 嘅 bot。
importScripts('core.js', 'fx.js', 'ai.js');
const on = HR.ai.bot((m) => postMessage(m));
onmessage = (e) => on(e.data);
