/**
 * 测试套件的共用躯壳。
 *
 * 以前每个套件各自抄一份 `check()` 和汇总脚：措辞、退出码、失败格式各写一遍。
 * 现在只在这里定义，顺带把「本套件跑了多少项」打出来——README 里的测试数
 * 由 `test/counts.mjs` 汇总这一行来核对，不再手抄。
 */

export function createHarness(label) {
  let checks = 0
  let failures = 0

  function check(name, condition, detail = '') {
    checks += 1
    if (condition) {
      console.log(`  ok   ${name}`)
    } else {
      failures += 1
      console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
    }
  }

  function done() {
    console.log('')
    if (failures > 0) {
      console.log(`${label}: ${failures} of ${checks} FAILED`)
      process.exitCode = 1
    } else {
      console.log(`${label}: ${checks} checks, all passed`)
    }
    return { checks, failures }
  }

  return {
    check,
    done,
    get checks() {
      return checks
    },
    get failures() {
      return failures
    },
  }
}
