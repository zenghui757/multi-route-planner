# scripts/dev

开发期的一次性脚本：接口探测（`probe-*`）、浏览器端到端验证（`verify-*`）、
截图重拍（`shot-*` / `retake-*`）、算法与解析回归（`test-*`）。

**这些脚本不参与构建，也不随发布产物分发**，保留在这里只为让验证过程可复现。

```bash
# 从项目根目录运行（相对路径基于根目录解析）
node scripts/dev/test-solver.mjs        # 纯算法，无需网络与 Key
node scripts/dev/test-parse-text.mjs    # 纯解析，无需网络与 Key

# 需要真实高德 Key 的脚本会读项目根目录的 .env.local；
# 浏览器验证类脚本需要先起 npm run dev。
```

新增或调整脚本时注意：本目录比 `scripts/` 深一层，
引用源码要写 `../../src/...`，引用公共工具要写 `../lib/...`。
