package com.autamedica.companion;

interface IShizukuShellService {
    void destroy() = 16777114;
    int pingUid() = 1;
    String execJson(String command, int timeoutMs, int maxOutputBytes) = 2;
}
