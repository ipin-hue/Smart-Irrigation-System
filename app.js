
(() => {
    const cfg = window.APP_CONFIG || {};
    const $ = (id) => document.getElementById(id);

    let supabase = null;
    let pumpState = "OFF";
    let pumpMode = "AUTO";
    let chartData = [];
    let toastTimer;

    // =========================================
    // KONFIGURASI LIMA VARIABEL SENSOR
    // =========================================

    const chartSeries = [
        {
            key: "soil_moisture",
            label: "Kelembapan tanah",
            unit: "%",
            color: "#4d70ff",
            min: 0,
            max: 100
        },
        {
            key: "soil_temperature",
            label: "Suhu tanah",
            unit: "°C",
            color: "#d99a4b",
            min: 0,
            max: 50
        },
        {
            key: "air_temperature",
            label: "Suhu udara",
            unit: "°C",
            color: "#21834b",
            min: 0,
            max: 50
        },
        {
            key: "air_humidity",
            label: "Kelembapan udara",
            unit: "%",
            color: "#a855f7",
            min: 0,
            max: 100
        },
        {
            key: "light_intensity",
            label: "Intensitas cahaya",
            unit: "lux",
            color: "#e05252",
            min: 0,
            max: 20000
        }
    ];

    // =========================================
    // NOTIFIKASI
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
    // MONITORING SENSOR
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
    // PREDIKSI LSTM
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
    // STATUS POMPA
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
    // RIWAYAT PENYIRAMAN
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
    // GRAFIK LIMA VARIABEL SENSOR
    // =========================================

    // Mengambil 40 data sensor terakhir untuk grafik
async function fetchSensorHistory() {
    const { data, error } = await supabase
        .from(cfg.SENSOR_TABLE || "sensor_readings")
        .select(`
            created_at,
            soil_moisture,
            soil_temperature,
            air_temperature,
            air_humidity,
            light_intensity
        `)
        .order("created_at", {
            ascending: false
        })
        .limit(40);

    if (error) throw error;

    // Urutkan dari data terlama ke terbaru
    chartData = (data || []).reverse();

    drawAllCharts();
}

    // =========================================
    // AMBIL DATA SENSOR DARI SUPABASE
    // =========================================

    async function fetchLatest() {
        const { data, error } = await supabase
            .from(cfg.SENSOR_TABLE || "sensor_readings")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1);

        if (error) throw error;

        if (data?.[0]) {
            updateSensors(data[0]);
        }
    }

    // Mengambil 40 data sensor terakhir untuk grafik
async function fetchSensorHistory() {
    const { data, error } = await supabase
        .from(cfg.SENSOR_TABLE || "sensor_readings")
        .select(`
            created_at,
            soil_moisture,
            soil_temperature,
            air_temperature,
            air_humidity,
            light_intensity
        `)
        .order("created_at", {
            ascending: false
        })
        .limit(40);

    if (error) throw error;

    // Urutkan dari data terlama ke terbaru
    chartData = (data || []).reverse();

    drawAllCharts();
}

    // Mengambil 40 data sensor terakhir untuk grafik
    async function fetchSensorHistory() {
        const { data, error } = await supabase
            .from(cfg.SENSOR_TABLE || "sensor_readings")
            .select(
                "created_at,soil_moisture,soil_temperature,air_temperature,air_humidity,light_intensity"
            )
            .order("created_at", { ascending: false })
            .limit(40);

        if (error) throw error;

        // Urutkan dari waktu terlama ke terbaru
        chartData = (data || []).slice().reverse();

        drawChart();
    }

    // =========================================
    // AMBIL DATA PREDIKSI
    // =========================================

    async function fetchPrediction() {
        const { data, error } = await supabase
            .from(cfg.PREDICTION_TABLE || "irrigation_predictions")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1);

        if (error) throw error;

        if (data?.[0]) {
            updatePrediction(data[0]);
        }
    }

    // =========================================
    // AMBIL STATUS POMPA
    // =========================================

    async function fetchPump() {
        const { data, error } = await supabase
            .from(cfg.PUMP_TABLE || "pump_status")
            .select("*")
            .order("updated_at", { ascending: false })
            .limit(1);

        if (error) throw error;

        if (data?.[0]) {
            updatePump(
                data[0].state || data[0].pump_status,
                data[0].mode
            );
        }
    }

    // =========================================
    // AMBIL RIWAYAT PENYIRAMAN
    // =========================================

    async function fetchHistory() {
        const { data, error } = await supabase
            .from(cfg.PREDICTION_TABLE || "irrigation_predictions")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(Number(cfg.HISTORY_LIMIT || 8));

        if (error) throw error;

        renderHistory(data || []);
    }

    // =========================================
    // KONTROL POMPA MANUAL
    // =========================================

    async function sendPumpCommand(state) {
        if (pumpMode !== "MANUAL") {
            showToast("Ubah ke mode manual terlebih dahulu.");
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

            showToast("Mode pompa diubah ke " + mode + ".");

        } catch (err) {
            showToast(
                "Gagal mengubah mode: " + err.message
            );
        }
    }

    // =========================================
    // SUPABASE REALTIME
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
    });
}

    // =========================================
    // MODE DEMO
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
    // EVENT LISTENER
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

    window.addEventListener("resize", drawAllCharts);

    // =========================================
    // INISIALISASI SUPABASE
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

            $("deviceStatus").textContent = "Menunggu data";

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

                    $("deviceStatus").textContent = "Terhubung";
                })
                .catch(err => {
                    setConnection(
                        false,
                        "Koneksi database bermasalah"
                    );

                    showToast(
                        "Gagal mengambil data: " + err.message
                    );

                    console.error(err);
                });

            startRealtime();

        } catch (err) {
            setConnection(
                false,
                "Konfigurasi Supabase tidak valid"
            );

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

    setTimeout(drawAllCharts, 100);

})();
