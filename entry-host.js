import {apply as install} from './host.js'
import {mount} from './runtime.js'
export * from './host.js'
export function apply(ctx,config){
  return mount(ctx,config,'host',install)
}
