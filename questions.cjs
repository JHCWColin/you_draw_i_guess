'use strict';
const { readFile } = require('node:fs/promises');

module.exports = file => async (_, game) => {
  if (!['你画我猜', '你演我猜'].includes(game)) return null;
  try {
    const deck = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''))[game];
    if (!Array.isArray(deck) || !deck.length) return { error: game + '没有题目' };
    const questions = [];
    for (const row of deck) {
      const type = row?.题目类型, answer = row?.题目原文;
      if (typeof type !== 'string' || !type.trim() || typeof answer !== 'string' || !answer.trim()) {
        return { error: game + '第 ' + (questions.length + 1) + ' 题格式有误' };
      }
      questions.push({ type: type.trim(), answer: answer.trim() });
    }
    return { questions };
  } catch {
    return { error: '无法读取题库，请检查文件和 JSON 格式' };
  }
};
