package handlers

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type ScadaConfig struct {
	Mode                string `json:"mode"`                  // "mock" | "api"
	BaseURL             string `json:"base_url"`              // Real SCADA lookup endpoint
	APIKey              string `json:"api_key"`               // Optional Bearer/API key
	DefaultServerVendor string `json:"default_server_vendor"` // 自动默认服务器厂商，如 Maginfra / CKS
}

type ScadaRecord struct {
	RefNo               string   `json:"ref_no"`
	OccurredDate        string   `json:"occurred_date"`
	Source              string   `json:"source"`
	ComponentName       string   `json:"component_name"`
	ComponentSupplier   string   `json:"component_supplier"`
	ComponentPN         string   `json:"component_pn"`
	OriginalMPN         string   `json:"original_mpn"`
	DefectSymptom       string   `json:"defect_symptom"`
	ComponentDefectRate string   `json:"component_defect_rate"`
	ComponentBatch      string   `json:"component_batch"`
	ServerVendor        string   `json:"server_vendor"`
	WorkOrderNo         string   `json:"work_order_no"`
	RootCause           string   `json:"root_cause"`
	Responsibility      string   `json:"responsibility"`
	Report8D            string   `json:"report_8d"`
	DueDate             string   `json:"due_date"`
	AutoFields          []string `json:"auto_fields"`
	FromMode            string   `json:"from_mode"`
}

func (h *Handler) loadScadaConfig() ScadaConfig {
	cfg := ScadaConfig{
		Mode:                "mock",
		BaseURL:             "",
		APIKey:              "",
		DefaultServerVendor: "Maginfra",
	}
	rows, err := h.DB.Query(`SELECT key, value FROM system_settings WHERE key LIKE 'scada_%'`)
	if err != nil {
		return cfg
	}
	defer rows.Close()
	for rows.Next() {
		var k, v string
		if rows.Scan(&k, &v) != nil {
			continue
		}
		switch k {
		case "scada_mode":
			if v == "api" || v == "mock" {
				cfg.Mode = v
			}
		case "scada_base_url":
			cfg.BaseURL = v
		case "scada_api_key":
			cfg.APIKey = v
		case "scada_default_server_vendor":
			if v != "" {
				cfg.DefaultServerVendor = v
			}
		}
	}
	return cfg
}

func (h *Handler) GetScadaConfig(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, h.loadScadaConfig())
}

func (h *Handler) UpdateScadaConfig(w http.ResponseWriter, r *http.Request) {
	var req ScadaConfig
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "配置参数格式错误")
		return
	}
	if req.Mode != "api" {
		req.Mode = "mock"
	}
	req.BaseURL = strings.TrimSpace(req.BaseURL)
	req.APIKey = strings.TrimSpace(req.APIKey)
	req.DefaultServerVendor = strings.TrimSpace(req.DefaultServerVendor)
	if req.DefaultServerVendor == "" {
		req.DefaultServerVendor = "Maginfra"
	}
	if req.Mode == "api" && req.BaseURL == "" {
		writeError(w, http.StatusBadRequest, "切换到真实 SCADA 接口模式时，必须填写接口地址")
		return
	}

	now := time.Now().Format("2006-01-02 15:04:05")
	pairs := map[string]string{
		"scada_mode":                  req.Mode,
		"scada_base_url":              req.BaseURL,
		"scada_api_key":               req.APIKey,
		"scada_default_server_vendor": req.DefaultServerVendor,
	}
	for k, v := range pairs {
		_, err := h.DB.Exec(
			`INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)
			 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
			k, v, now,
		)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "保存配置失败")
			return
		}
	}
	writeJSON(w, http.StatusOK, req)
}

func mockScadaCatalog(defaultVendor string) []ScadaRecord {
	today := time.Now().Format("2006-01-02")
	due := time.Now().AddDate(0, 0, 7).Format("2006-01-02")
	autoAll := []string{
		"occurred_date", "source", "component_name", "component_supplier",
		"component_pn", "original_mpn", "defect_symptom", "server_vendor",
		"root_cause", "responsibility", "report_8d", "due_date",
	}
	return []ScadaRecord{
		{
			RefNo:               "SAP-LOT-882099",
			OccurredDate:        today,
			Source:              "IQC",
			ComponentName:       "DRAM",
			ComponentSupplier:   "Samsung",
			ComponentPN:         "M321R4GA3EB3-CCP",
			OriginalMPN:         "M321R4GA3EB3-CCPEC",
			DefectSymptom:       "CE&UE",
			ComponentDefectRate: "0.99%",
			ComponentBatch:      "2621",
			ServerVendor:        defaultVendor,
			WorkOrderNo:         "SAP-LOT-882099",
			RootCause:           "SCADA 来料检验：高温老化复测触发多位 ECC 纠错异常，指向 2621 颗粒批次",
			Responsibility:      "来料问题",
			Report8D:            "https://example.invalid/8d/SAP-LOT-882099_DRAM_8D.pdf",
			DueDate:             due,
			AutoFields:          autoAll,
			FromMode:            "mock",
		},
		{
			RefNo:               "SAP-LOT-882105",
			OccurredDate:        today,
			Source:              "IQC",
			ComponentName:       "NVMe",
			ComponentSupplier:   "Samsung",
			ComponentPN:         "MZQL23T8HCLS-00A07",
			OriginalMPN:         "MZQL23T8HCLS-00A07",
			DefectSymptom:       "Disable",
			ComponentDefectRate: "100%",
			ComponentBatch:      "2622",
			ServerVendor:        defaultVendor,
			WorkOrderNo:         "SAP-LOT-882105",
			RootCause:           "SCADA 来料检验：抽检上电不认盘，固件版本与 ECO 基线不匹配",
			Responsibility:      "来料问题",
			Report8D:            "https://example.invalid/8d/SAP-LOT-882105_NVMe_8D.pdf",
			DueDate:             due,
			AutoFields:          autoAll,
			FromMode:            "mock",
		},
		{
			RefNo:               "SAP-LOT-882118",
			OccurredDate:        today,
			Source:              "IQC",
			ComponentName:       "NIC",
			ComponentSupplier:   "Nvidia",
			ComponentPN:         "MCX75310AAS-NEAT",
			OriginalMPN:         "MCX75310AAS-NEAT",
			DefectSymptom:       "LinkDown",
			ComponentDefectRate: "1.5%",
			ComponentBatch:      "2620",
			ServerVendor:        defaultVendor,
			WorkOrderNo:         "SAP-LOT-882118",
			RootCause:           "SCADA 来料检验：端口环回压测出现间歇性 LinkDown，待联合核查光模块兼容性",
			Responsibility:      "兼容性问题",
			Report8D:            "https://example.invalid/8d/SAP-LOT-882118_NIC_8D.pdf",
			DueDate:             due,
			AutoFields:          autoAll,
			FromMode:            "mock",
		},
		{
			RefNo:               "SAP-LOT-882130",
			OccurredDate:        today,
			Source:              "IQC",
			ComponentName:       "DRAM",
			ComponentSupplier:   "Hynix",
			ComponentPN:         "HMCG94AGBRA181N",
			OriginalMPN:         "HMCG94AGBRA181N-AA",
			DefectSymptom:       "CE",
			ComponentDefectRate: "0.42%",
			ComponentBatch:      "2623",
			ServerVendor:        defaultVendor,
			WorkOrderNo:         "SAP-LOT-882130",
			RootCause:           "SCADA 来料检验：单颗粒地址行偶发可纠正错误（CE）超阈值",
			Responsibility:      "来料问题",
			Report8D:            "https://example.invalid/8d/SAP-LOT-882130_Hynix_8D.pdf",
			DueDate:             due,
			AutoFields:          autoAll,
			FromMode:            "mock",
		},
	}
}

func (h *Handler) ScadaLookup(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("query"))
	cfg := h.loadScadaConfig()

	if cfg.Mode == "api" && cfg.BaseURL != "" {
		target := cfg.BaseURL
		if strings.Contains(target, "?") {
			target += "&query=" + url.QueryEscape(q)
		} else {
			target += "?query=" + url.QueryEscape(q)
		}
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target, nil)
		if err != nil {
			writeError(w, http.StatusBadGateway, "SCADA 接口地址无效")
			return
		}
		if cfg.APIKey != "" {
			req.Header.Set("Authorization", "Bearer "+cfg.APIKey)
		}
		client := &http.Client{Timeout: 8 * time.Second}
		resp, err := client.Do(req)
		if err != nil {
			writeError(w, http.StatusBadGateway, fmt.Sprintf("连接 SCADA 接口失败：%v", err))
			return
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode >= 400 {
			writeError(w, http.StatusBadGateway, fmt.Sprintf("SCADA 接口返回异常 (%d)", resp.StatusCode))
			return
		}
		var rec ScadaRecord
		if err := json.Unmarshal(body, &rec); err != nil {
			writeError(w, http.StatusBadGateway, "解析 SCADA 返回数据失败")
			return
		}
		if rec.ServerVendor == "" {
			rec.ServerVendor = cfg.DefaultServerVendor
		}
		rec.FromMode = "api"
		writeJSON(w, http.StatusOK, rec)
		return
	}

	catalog := mockScadaCatalog(cfg.DefaultServerVendor)
	if q == "" {
		writeJSON(w, http.StatusOK, map[string]any{
			"mode":    cfg.Mode,
			"samples": catalog,
		})
		return
	}

	upper := strings.ToUpper(q)
	for _, rec := range catalog {
		if strings.Contains(strings.ToUpper(rec.RefNo), upper) ||
			strings.Contains(strings.ToUpper(rec.ComponentPN), upper) ||
			strings.Contains(strings.ToUpper(rec.OriginalMPN), upper) ||
			strings.Contains(strings.ToUpper(rec.ComponentName), upper) ||
			strings.Contains(strings.ToUpper(rec.ComponentSupplier), upper) {
			writeJSON(w, http.StatusOK, rec)
			return
		}
	}

	writeError(w, http.StatusNotFound, fmt.Sprintf("未在 SCADA 中找到与「%s」匹配的来料异常记录", q))
}

func (h *Handler) ScadaPNLookup(w http.ResponseWriter, r *http.Request) {
	pn := strings.TrimSpace(r.URL.Query().Get("pn"))
	if pn == "" {
		writeError(w, http.StatusBadRequest, "请先输入部件 PN")
		return
	}
	cfg := h.loadScadaConfig()
	upper := strings.ToUpper(pn)
	for _, rec := range mockScadaCatalog(cfg.DefaultServerVendor) {
		if strings.ToUpper(rec.ComponentPN) == upper || strings.Contains(strings.ToUpper(rec.ComponentPN), upper) {
			writeJSON(w, http.StatusOK, map[string]string{
				"component_pn":       rec.ComponentPN,
				"original_mpn":       rec.OriginalMPN,
				"component_name":     rec.ComponentName,
				"component_supplier": rec.ComponentSupplier,
			})
			return
		}
	}
	writeError(w, http.StatusNotFound, "未找到该 PN 的原厂 MPN 映射关系")
}
