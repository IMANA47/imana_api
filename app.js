import { createServer } from "node:http"
import { readUsers, createUser, deleteUser, checkUserLogin } from "./api/usersApi.js"
import { readProjects, createProject, deleteProject } from "./api/projectsApi.js"

const routes = {
    "/users": {
        GET: readUsers,
        POST: createUser,
        DELETE: (req, url) => deleteUser(url.searchParams.get("id"))
    },
    "/projects": {
        GET: readProjects,
        POST: createProject,
        DELETE: (req, url) => deleteProject(url.searchParams.get("id"))
    },
    "/checkUser": {
        GET: (req, url) => checkUserLogin(
            url.searchParams.get("email"),
            url.searchParams.get("pass")
        )
    }
}

function sendJson(res, statusCode, data) {
    res.statusCode = statusCode
    res.end(JSON.stringify(data))
}

const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8")
    res.setHeader("Access-Control-Allow-Origin", "*")
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Origin, Authorization")
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")

    if (req.method === "OPTIONS") {
        res.statusCode = 204
        res.end()
        return
    }

    try {
        const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`)
        const route = routes[url.pathname]

        if (!route) {
            sendJson(res, 404, { error: "Not found" })
            return
        }

        const handler = route[req.method]
        if (!handler) {
            res.setHeader("Allow", [...Object.keys(route), "OPTIONS"].join(", "))
            sendJson(res, 405, { error: "Method not allowed" })
            return
        }

        if (req.method === "DELETE" && !url.searchParams.get("id")) {
            sendJson(res, 400, { error: "The id query parameter is required" })
            return
        }

        if (url.pathname === "/checkUser" &&
            (!url.searchParams.get("email") || !url.searchParams.get("pass"))) {
            sendJson(res, 400, { error: "The email and pass query parameters are required" })
            return
        }

        const result = await handler(req, url)
        sendJson(res, 200, result)
    } catch (error) {
        console.error("API request failed:", error)
        const isInvalidJson = error instanceof SyntaxError
        sendJson(res, isInvalidJson ? 400 : 500, {
            error: isInvalidJson ? "Invalid JSON request body" : "Internal server error"
        })
    }
})

const port = Number(process.env.PORT ?? 3002)
server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
        console.error(`Port ${port} is already in use. Set PORT to use another port.`)
        process.exitCode = 1
        return
    }

    console.error("Unable to start API server:", error)
    process.exitCode = 1
})

server.listen(port, () => {
    console.log(`API listening at http://localhost:${port}`)
})
