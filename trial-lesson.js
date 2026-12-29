import {mountLesson} from './lesson.js'
export function trialLesson({trial,...options}){
  return mountLesson({...options,library:trial})
}
