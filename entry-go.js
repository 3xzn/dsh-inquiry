import {apply as install} from './go.js'
import {mount} from './runtime.js'
export * from './go.js'
export function apply(ctx,config){
  return mount(ctx,config,'go',install)
}
