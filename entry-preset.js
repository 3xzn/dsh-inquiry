import {apply as install} from './preset.js'
import {mount} from './runtime.js'
export * from './preset.js'
export function apply(ctx,config){
  return mount(ctx,config,'preset',install)
}
