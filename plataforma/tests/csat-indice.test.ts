import { test } from 'node:test'
import assert from 'node:assert/strict'
import { achaIndexado, achaLinear } from '../src/csat/nativo/base'

test('MATCH indexado dá a mesma posição que a busca linear', () => {
  const col = ['Matrícula', 4725935, '4725935', 'ABC123', 'abc123', 98, null, 'Jóse', 'JOSÉ', 4725935, '']
  const busca = achaIndexado(col)
  for (const v of [4725935, '4725935', 'abc123', 'ABC123', 98, '98', 'jóse', 'josé', 'José', 'nada', '', 'ABC*', 'A?C123', 0, 123]) {
    assert.equal(busca(v), achaLinear(v, col), `valor ${String(v)}`)
  }
})

import { contadorDeIguais } from '../src/csat/nativo/base'
test('contador de iguais = COUNTIF sobre as chaves já vistas (com e sem curinga)', () => {
  const chaves = ['C1', 'c1', 'C2', 'joão|oi', 'JOÃO|OI', 'ana|por que?', 'ana|por que!', 'ana|por que?', 'x*', 'xa', 'C1']
  const conta = contadorDeIguais(), vistas: string[] = []
  const igual = (p: string, v: string) => (/[*?~]/.test(p) ? new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/~([*?~])/g, '\\$1').replace(/(?<!\\)\*/g, '.*').replace(/(?<!\\)\?/g, '.') + '$', 'i').test(v) : p.toLowerCase() === v.toLowerCase())
  for (const c of chaves) { vistas.push(c); assert.equal(conta(c), vistas.filter((v) => igual(c, v)).length, c) }
})

test('contador com curingas: "?" só compara textos do mesmo tamanho, "~" escapa', () => {
  const ch = ['ana|oi?', 'ana|oi!', 'ANA|OI?', 'ana|oi??', 'b|~*x', 'b|*x', 'b|a~?', 'b|a?', 'b|ab', 'z|*', 'z|qualquer', 'z|~~*']
  const conta = contadorDeIguais(), vistas: string[] = []
  const re = (p: string) => { let r = ''; for (let i = 0; i < p.length; i++) { const c = p[i]; if (c === '~' && i + 1 < p.length && /[*?~]/.test(p[i + 1])) { r += '\\' + p[++i]; continue } r += c === '*' ? '[\\s\\S]*' : c === '?' ? '[\\s\\S]' : c.replace(/[.+^${}()|[\]\\/-]/g, '\\$&') } return new RegExp('^' + r + '$', 'i') }
  for (const c of ch) { vistas.push(c); const esperado = /[*?~]/.test(c) ? vistas.filter((v) => re(c).test(v)).length : vistas.filter((v) => v.toLowerCase() === c.toLowerCase()).length; assert.equal(conta(c), esperado, c) }
})
