import { init } from './index'
import { readScriptSetup } from './script-options'

const script = document.currentScript as HTMLScriptElement | null

const setup = script
  ? readScriptSetup(script.dataset, script.src, location.href)
  : null

if (setup) {
  init({ ...setup.options, framework: 'script' })
  if (setup.errorsScript) {
    const errors = document.createElement('script')
    errors.async = true
    errors.src = setup.errorsScript.src
    Object.assign(errors.dataset, setup.errorsScript.data)
    document.head.appendChild(errors)
  }
}
