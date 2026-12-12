import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createServer } from "node:net"
import { after, before, test } from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..")
let serverProcess
let baseUrl

async function getAvailablePort() {
    const portServer = createServer()
    portServer.listen(0, "127.0.0.1")
    await new Promise((resolveListen, reject) => {
        portServer.once("listening", resolveListen)
        portServer.once("error", reject)
    })
    const { port } = portServer.address()
    await new Promise((resolveClose, reject) => {
        portServer.close((error) => error ? reject(error) : resolveClose())
    })
    return port
}

before(async () => {
    const port = await getAvailablePort()
    baseUrl = `http://127.0.0.1:${port}`
    serverProcess = spawn(process.execPath, ["app.js"], {
        cwd: projectRoot,
        env: { ...process.env, PORT: String(port) },
        stdio: "ignore"
    })

    for (let attempt = 0; attempt < 50; attempt += 1) {
        if (serverProcess.exitCode !== null) {
            throw new Error(`API process exited with code ${serverProcess.exitCode}`)
        }

        try {
            const response = await fetch(`${baseUrl}/users`)
            if (response.ok) return
        } catch {
            await delay(100)
        }
    }

    throw new Error("API did not start within 5 seconds")
})

after(() => {
    if (serverProcess && serverProcess.exitCode === null) {
        serverProcess.kill()
    }
})

test("GET users and projects returns JSON data", async () => {
    const usersResponse = await fetch(`${baseUrl}/users`)
    assert.equal(usersResponse.status, 200)
    const users = await usersResponse.json()
    assert.ok(Array.isArray(users))
    assert.ok(users.every((user) => user.pass === "******"))

    const projectsResponse = await fetch(`${baseUrl}/projects`)
    assert.equal(projectsResponse.status, 200)
    assert.ok(Array.isArray(await projectsResponse.json()))
})

test("CORS preflight, unknown routes, and unsupported methods are handled", async () => {
    const preflight = await fetch(`${baseUrl}/users`, { method: "OPTIONS" })
    assert.equal(preflight.status, 204)
    assert.match(preflight.headers.get("access-control-allow-methods"), /GET/)

    const missing = await fetch(`${baseUrl}/missing`)
    assert.equal(missing.status, 404)
    assert.deepEqual(await missing.json(), { error: "Not found" })

    const unsupported = await fetch(`${baseUrl}/users`, { method: "PUT" })
    assert.equal(unsupported.status, 405)
    assert.match(unsupported.headers.get("allow"), /GET/)
})

test("invalid request data returns a client error without stopping the server", async () => {
    const malformedJson = await fetch(`${baseUrl}/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{"
    })
    assert.equal(malformedJson.status, 400)
    assert.deepEqual(await malformedJson.json(), { error: "Invalid JSON request body" })

    const missingId = await fetch(`${baseUrl}/projects`, { method: "DELETE" })
    assert.equal(missingId.status, 400)

    const missingCredentials = await fetch(`${baseUrl}/checkUser`)
    assert.equal(missingCredentials.status, 400)

    const stillRunning = await fetch(`${baseUrl}/projects`)
    assert.equal(stillRunning.status, 200)
})
