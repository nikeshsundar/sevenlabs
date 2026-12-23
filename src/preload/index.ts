import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../shared/bridge'

const ask = ipcRenderer.invoke.bind(ipcRenderer)
const on = <T extends unknown[]>(channel: string, call: (...values: T) => void): void => {
  ipcRenderer.on(channel, (_event, ...values) => call(...(values as T)))
}

const bridge: Bridge = {
  settings: () => ask('settings'),
  change: (settings) => ask('change', settings),
  voices: () => ask('voices'),
  say: (wish) => ask('say', wish),
  warm: () => ipcRenderer.send('warm'),
  stop: (id) => ipcRenderer.send('stop', id),
  onStep: (call) => on('step', call),
  draft: (recording, clean, ear) => ask('draft', recording, clean, ear),
  invent: (id, style) => ask('invent', id, style),
  keep: (draft, name) => ask('keep', draft, name),
  rename: (voice, name) => ask('rename', voice, name),
  forget: (voice) => ask('forget', voice),
  sampleOf: (voice) => ask('sample', voice),
  hear: (id, samples) => ask('hear', id, samples),
  save: (name, content) => ask('save', name, content),
  copy: (text) => ipcRenderer.send('copy', text),
  onDictation: (call) => on('dictation', call),
  onNote: (call) => on('note', call),
  dictated: (samples, problem) => ipcRenderer.send('dictated', samples, problem)
}

contextBridge.exposeInMainWorld('calliope', bridge)
