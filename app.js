
(() => {
    // =========================================
    // 1. KONFIGURASI
    // =========================================

    const cfg = window.APP_CONFIG || {};
    const $ = (id) => document.getElementById(id);

    let supabase = null;
    let pumpState = "OFF";
    let pumpMode = "AUTO";
    let chartData = [];
    let toastTimer;

    // =========================================
    // 2. NOTIFIKASI DAN FORMAT DATA
    // =========================================

    function showToast(message) {
        $("toast").textContent = message;
        $("toast").classList.add("show");

        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            $("toast").classList.remove("show");
        }, 3200);
    }

    function setConnection(ok, text) {
        $("connection").classList.toggle("disconnected", !ok);
        $("connectionText").textContent = text;
    }

    function formatNumber(value, digits = 1) {
        if (
            value === null ||
            value === undefined ||
            value === "" ||
            !Number.isFinite(Number(value))
        ) {
            return "—";
        }

        return Number(value).toLocaleString("id-ID", {
            maximumFractionDigits: digits
        });
    }

    // =========================================
    // 3. MONITORING SENSOR
    // =========================================

    function updateSensors(row) {
        $("soilMoisture").textContent =
            formatNumber(row.soil_moisture, 0);

        $("soilTemp").textContent =
            formatNumber(row.soil_temperature, 1);

        $("airTemp").textContent =
            formatNumber(row.air_temperature, 1);

        $("airHumidity").textContent =
            formatNumber(row.air_humidity, 0);

        $("light").textContent =
            formatNumber(row.light_intensity, 0);
    }

    // =========================================
    // 4. PREDIKSI LSTM
    // =========================================

    function updatePrediction(row) {
        const klass = Number(
            row.prediction_class ?? row.prediction ?? 0
        );

        const needsWater = klass === 1;

        $("predictionPill").textContent = needsWater
            ? "Perlu penyiraman — kelas 1"
            : "Tidak perlu menyiram — kelas 0";

        $("predictionPill").classList.toggle(
            "neutral",
            !needsWater
        );

        $("probability").textContent =
            row.probability == null
                ? "—"
                : formatNumber(row.probability, 2);

        $("predictionTime").textContent = row.created_at
            ? new Date(row.created_at).toLocaleTimeString(
                "id-ID",
                {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Makassar"
                }
            ) + " WITA"
            : "—";
    }

    // =========================================
    // 5. STATUS POMPA
    // =========================================

    function updatePump(state, mode) {
        pumpState =
            String(state || "OFF").toUpperCase() === "ON"
                ? "ON"
                : "OFF";

        pumpMode = String(
            mode || pumpMode || "AUTO"
        ).toUpperCase();

        $("pumpStatus").textContent =
            pumpState === "ON" ? "Menyala" : "Mati";

        $("pumpStatus").className =
            "status-pill " +
            (pumpState === "ON" ? "on" : "off");

        $("pumpMode").textContent =
            pumpMode === "MANUAL"
                ? "Mode manual"
                : "Mode otomatis";

        $("decisionSource").textContent =
            pumpMode === "MANUAL"
                ? "Perintah manual"
                : "Model LSTM";

        $("pumpOn").classList.toggle(
            "active",
            pumpState === "ON"
        );

        $("pumpOff").classList.toggle(
            "active",
            pumpState === "OFF"
        );

        $("modeToggle").textContent =
            pumpMode === "MANUAL"
                ? "Beralih ke otomatis"
                : "Beralih ke manual";
    }

    // =========================================
    // 6. RIWAYAT PENYIRAMAN
    // =========================================

    function renderHistory(rows) {
        const body = $("historyBody");
        body.innerHTML = "";

        (rows || [])
            .slice(0, Number(cfg.HISTORY_LIMIT || 8))
            .forEach(row => {
                const tr = document.createElement("tr");

                const time = row.created_at
                    ? new Date(row.created_at).toLocaleTimeString(
                        "id-ID",
                        {
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: "Asia/Makassar"
                        }
                    )
                    : (row.time || "—");

                const moisture =
                    row.soil_moisture == null
                        ? "—"
                        : formatNumber(row.soil_moisture, 0) + "%";

                const klass = Number(
                    row.prediction_class ?? row.prediction ?? 0
                );

                const pump = String(
                    row.pump_status || "OFF"
                ).toUpperCase();

                [
                    time,
                    moisture,
                    klass + " — " +
                        (klass === 1
                            ? "perlu menyiram"
                            : "tidak perlu"),
                    pump === "ON" ? "Menyala" : "Mati"
                ].forEach(value => {
                    const td = document.createElement("td");
                    td.textContent = value;
                    tr.appendChild(td);
                });

                body.appendChild(tr);
            });
    }

    // =========================================
    // 7. FUNGSI DASAR GRAFIK
    // =========================================

    function drawSingleChart(canvasId, series, maxValue) {
        const canvas = $(canvasId);

        if (!canvas) {
            console.warn("Canvas tidak ditemukan:", canvasId);
            return;
        }

        const rect = canvas.getBoundingClientRect();

        if (!rect.width || !rect.height) return;

        const dpr = window.devicePixelRatio || 1;

        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);

        const ctx = canvas.getContext("2d");

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const width = rect.width;
        const height = rect.height;

        const left = 44;
        const right = 12;
        const top = 12;
        const bottom = 25;

        const plotWidth = width - left - right;
        const plotHeight = height - top - bottom;

        ctx.clearRect(0, 0, width, height);

        // Garis bantu sumbu Y
        ctx.font = "10px sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";

        for (let tick = 0; tick <= 4; tick++) {
            const value = (maxValue / 4) * tick;

            const y =
                top + plotHeight -
                (tick / 4) * plotHeight;

            ctx.beginPath();
            ctx.strokeStyle = "#e5eaf1";
            ctx.lineWidth = 1;

            ctx.moveTo(left, y);
            ctx.lineTo(width - right, y);
            ctx.stroke();

            ctx.fillStyle = "#73839b";

            ctx.fillText(
                formatNumber(value, 0),
                left - 7,
                y
            );
        }

        // Pesan ketika belum ada data
        if (!chartData.length) {
            ctx.fillStyle = "#9aa8ba";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            ctx.fillText(
                "Belum ada data sensor",
                width / 2,
                height / 2
            );

            return;
        }

        // Menggambar garis setiap variabel
        series.forEach(item => {
            ctx.beginPath();

            ctx.strokeStyle = item.color;
            ctx.lineWidth = 2;
            ctx.lineJoin = "round";
            ctx.lineCap = "round";

            let started = false;

            chartData.forEach((row, index) => {
                const raw = row[item.key];

                if (
                    raw === null ||
                    raw === undefined ||
                    raw === ""
                ) {
                    started = false;
                    return;
                }

                const value = Number(raw);

                if (!Number.isFinite(value)) {
                    started = false;
                    return;
                }

                const x =
                    left +
                    (index / Math.max(chartData.length - 1, 1)) *
                    plotWidth;

                const normalized = Math.max(
                    0,
                    Math.min(1, value / maxValue)
                );

                const y =
                    top + plotHeight -
                    normalized * plotHeight;

                if (started) {
                    ctx.lineTo(x, y);
                } else {
                    ctx.moveTo(x, y);
                    started = true;
                }
            });

            ctx.stroke();
        });

        // Label waktu
        function getTime(row) {
            if (!row || !row.created_at) return "—";

            const date = new Date(row.created_at);

            if (Number.isNaN(date.getTime())) return "—";

            return date.toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Asia/Makassar"
            });
        }

        ctx.fillStyle = "#73839b";
        ctx.font = "10px sans-serif";
        ctx.textBaseline = "alphabetic";

        ctx.textAlign = "left";
        ctx.fillText(
            getTime(chartData[0]),
            left,
            height - 5
        );

        ctx.textAlign = "right";
        ctx.fillText(
            getTime(chartData[chartData.length - 1]),
            width - right,
            height - 5
        );
    }

    // =========================================
    // 8. GRAFIK KELEMBAPAN
    // =========================================

    function drawHumidityChart() {
        drawSingleChart(
            "humidityChart",
            [
                {
                    key: "soil_moisture",
                    color: "#4d70ff"
                },
                {
                    key: "air_humidity",
                    color: "#a855f7"
                }
            ],
            100
        );
    }

    // =========================================
    // 9. GRAFIK SUHU
    // =========================================

    function drawTemperatureChart() {
        drawSingleChart(
            "temperatureChart",
            [
                {
                    key: "soil_temperature",
                    color: "#d99a4b"
                },
                {
                    key: "air_temperature",
                    color: "#21834b"
                }
            ],
            50
        );
    }

    // =========================================
    // 10. GRAFIK INTENSITAS CAHAYA
    // =========================================

    function drawLightChart() {
        drawSingleChart(
            "lightChart",
            [
                {
                    key: "light_intensity",
                    color: "#e05252"
                }
            ],
            20000
        );
    }

    // =========================================
    // 11. MENAMPILKAN SEMUA GRAFIK
    // =========================================

    function drawAllCharts() {
        drawHumidityChart();
        drawTemperatureChart();
        drawLightChart();
    }

    // =========================================
    // 12. MENGAMBIL RIWAYAT SENSOR
    // =========================================

    async function fetchSensorHistory() {
        const { data, error } = await supabase
            .from(cfg.SENSOR_TABLE || "sensor_readings")
            .select(
                "created_at,soil_moisture,soil_temperature,air_temperature,air_humidity,light_intensity"
            )
            .order("created_at", {
                ascending: false
            })
            .limit(40);

        if (error) throw error;

        chartData = (data || []).slice().reverse();

        drawAllCharts();
    }

    // =========================================
    // 13. MENGAMBIL SENSOR TERBARU
    // =========================================

    async function fetchLatest() {
        const { data, error } = await supabase
            .from(cfg.SENSOR_TABLE || "sensor_readings")
            .select("*")
            .order("created_at", {
                ascending: false
            })
            .limit(1);

        if (error) throw error;

        if (data && data.length > 0) {
            updateSensors(data[0]);
        }
    }

    // =========================================
    // 14. MENGAMBIL PREDIKSI TERBARU
    // =========================================

    async function fetchPrediction() {
        const { data, error } = await supabase
            .from(cfg.PREDICTION_TABLE || "irrigation_predictions")
            .select("*")
            .order("created_at", {
                ascending: false
            })
            .limit(1);

        if (error) throw error;

        if (data && data.length > 0) {
            updatePrediction(data[0]);
        }
    }

    // =========================================
    // 15. MENGAMBIL STATUS POMPA
    // =========================================

    async function fetchPump() {
        const { data, error } = await supabase
            .from(cfg.PUMP_TABLE || "pump_status")
            .select("*")
            .order("updated_at", {
                ascending: false
            })
            .limit(1);

        if (error) throw error;

        if (data && data.length > 0) {
            updatePump(
                data[0].state || data[0].pump_status,
                data[0].mode
            );
        }
    }

    // =========================================
    // 16. MENGAMBIL RIWAYAT PENYIRAMAN
    // =========================================

    async function fetchHistory() {
        const { data, error } = await supabase
            .from(cfg.PREDICTION_TABLE || "irrigation_predictions")
            .select("*")
            .order("created_at", {
                ascending: false
            })
            .limit(Number(cfg.HISTORY_LIMIT || 8));

        if (error) throw error;

        renderHistory(data || []);
    }

    // =========================================
    // 17. KONTROL POMPA MANUAL
    // =========================================

    async function sendPumpCommand(state) {
        if (pumpMode !== "MANUAL") {
            showToast(
                "Ubah ke mode manual terlebih dahulu."
            );
            return;
        }

        if (!cfg.API_BASE_URL) {
            showToast(
                "Backend belum dikonfigurasi. Isi API_BASE_URL di config.js."
            );
            return;
        }

        try {
            $("pumpOn").disabled = true;
            $("pumpOff").disabled = true;

            const response = await fetch(
                cfg.API_BASE_URL +
                (cfg.PUMP_ENDPOINT || "/api/pump"),
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        state,
                        mode: "MANUAL",
                        source: "web_dashboard"
                    })
                }
            );

            if (!response.ok) {
                throw new Error(
                    "Backend merespons HTTP " + response.status
                );
            }

            const result = await response.json().catch(() => ({}));

            if (result.state || result.pump_status) {
                updatePump(
                    result.state || result.pump_status,
                    "MANUAL"
                );
            }

            showToast(
                "Perintah " + state + " berhasil dikirim ke backend."
            );

        } catch (err) {
            showToast(
                "Gagal mengirim perintah: " + err.message
            );
        } finally {
            $("pumpOn").disabled = false;
            $("pumpOff").disabled = false;
        }
    }

    // =========================================
    // 18. MENGUBAH MODE POMPA
    // =========================================

    async function setMode(mode) {
        if (!cfg.API_BASE_URL) {
            showToast(
                "Backend belum dikonfigurasi. Mode belum dapat diubah."
            );
            return;
        }

        try {
            const response = await fetch(
                cfg.API_BASE_URL +
                (cfg.PUMP_ENDPOINT || "/api/pump"),
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        mode,
                        state: pumpState,
                        source: "web_dashboard"
                    })
                }
            );

            if (!response.ok) {
                throw new Error("HTTP " + response.status);
            }

            updatePump(pumpState, mode);

            showToast(
                "Mode pompa diubah ke " + mode + "."
            );

        } catch (err) {
            showToast(
                "Gagal mengubah mode: " + err.message
            );
        }
    }

    // =========================================
    // 19. SUPABASE REALTIME
    // =========================================

    function startRealtime() {
        const sensorTable =
            cfg.SENSOR_TABLE || "sensor_readings";

        const predictionTable =
            cfg.PREDICTION_TABLE || "irrigation_predictions";

        const pumpTable =
            cfg.PUMP_TABLE || "pump_status";

        const channel = supabase.channel(
            "smart-irrigation-live"
        );

        // Data sensor baru
        channel.on(
            "postgres_changes",
            {
                event: "INSERT",
                schema: "public",
                table: sensorTable
            },
            payload => {
                const row = payload.new;

                updateSensors(row);

                chartData.push(row);

                chartData.sort((a, b) =>
                    new Date(a.created_at) -
                    new Date(b.created_at)
                );

                chartData = chartData.slice(-40);

                drawAllCharts();
            }
        );

        // Data prediksi baru
        channel.on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: predictionTable
            },
            payload => {
                const row = payload.new || {};

                updatePrediction(row);

                fetchHistory().catch(console.error);
            }
        );

        // Status pompa
        channel.on(
            "postgres_changes",
            {
                event: "*",
                schema: "public",
                table: pumpTable
            },
            payload => {
                const row = payload.new || {};

                updatePump(
                    row.state || row.pump_status,
                    row.mode
                );
            }
        );

        channel.subscribe(status => {
            if (status === "SUBSCRIBED") {
                setConnection(
                    true,
                    "Terhubung · data langsung dari basis data"
                );
            }

            if (status === "CHANNEL_ERROR") {
                console.error(
                    "Supabase Realtime mengalami kesalahan."
                );
            }
        });
    }

    // =========================================
    // 20. MODE DEMO
    // =========================================

    function startDemo() {
        renderHistory([]);

        updatePump("OFF", "AUTO");

        chartData = [];

        drawAllCharts();

        $("controlNote").textContent =
            "Mode demo: isi API_BASE_URL dan aktifkan backend untuk mengendalikan pompa fisik.";
    }

    // =========================================
    // 21. EVENT LISTENER
    // =========================================

    $("pumpOn").addEventListener(
        "click",
        () => sendPumpCommand("ON")
    );

    $("pumpOff").addEventListener(
        "click",
        () => sendPumpCommand("OFF")
    );

    $("modeToggle").addEventListener(
        "click",
        () => setMode(
            pumpMode === "MANUAL" ? "AUTO" : "MANUAL"
        )
    );

    window.addEventListener(
        "resize",
        drawAllCharts
    );

    // =========================================
    // 22. INISIALISASI SUPABASE
    // =========================================

    if (
        cfg.SUPABASE_URL &&
        cfg.SUPABASE_ANON_KEY &&
        window.supabase
    ) {
        try {
            supabase = window.supabase.createClient(
                cfg.SUPABASE_URL,
                cfg.SUPABASE_ANON_KEY
            );

            $("deviceStatus").textContent =
                "Menunggu data";

            $("controlNote").textContent =
                "Pilih mode manual untuk mengaktifkan tombol ON/OFF.";

            Promise.all([
                fetchLatest(),
                fetchSensorHistory(),
                fetchPrediction(),
                fetchPump(),
                fetchHistory()
            ])
                .then(() => {
                    setConnection(
                        true,
                        "Terhubung · data dari Supabase"
                    );

                    $("deviceStatus").textContent =
                        "Terhubung";

                    drawAllCharts();
                })
                .catch(err => {
                    setConnection(
                        false,
                        "Koneksi database bermasalah"
                    );

                    showToast(
                        "Gagal mengambil data: " + err.message
                    );

                    console.error(
                        "Kesalahan mengambil data Supabase:",
                        err
                    );
                });

            startRealtime();

        } catch (err) {
            setConnection(
                false,
                "Konfigurasi Supabase tidak valid"
            );

            console.error(err);
            startDemo();
        }

    } else {
        startDemo();

        setConnection(
            false,
            "Mode demo — konfigurasi Supabase diperlukan"
        );

        $("deviceStatus").textContent = "Demo";
    }

    // Gambar grafik setelah halaman selesai ditampilkan
    setTimeout(drawAllCharts, 300);

})();
