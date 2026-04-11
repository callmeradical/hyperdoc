use pulldown_cmark::{html, Options, Parser};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExportFormat {
    Html,
    Pdf,
}

impl ExportFormat {
    pub fn as_str(self) -> &'static str {
        match self {
            ExportFormat::Html => "html",
            ExportFormat::Pdf => "pdf",
        }
    }

    fn default_extension(self) -> &'static str {
        self.as_str()
    }

    fn dialog_filter_name(self) -> &'static str {
        match self {
            ExportFormat::Html => "HTML Document",
            ExportFormat::Pdf => "PDF Document",
        }
    }

    fn dialog_filter_extensions(self) -> &'static [&'static str] {
        match self {
            ExportFormat::Html => &["html", "htm"],
            ExportFormat::Pdf => &["pdf"],
        }
    }
}

impl TryFrom<&str> for ExportFormat {
    type Error = String;

    fn try_from(value: &str) -> Result<Self, Self::Error> {
        match value.to_ascii_lowercase().as_str() {
            "html" => Ok(ExportFormat::Html),
            "pdf" => Ok(ExportFormat::Pdf),
            other => Err(format!("Unsupported export format: {other}")),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct ExportDocumentResponse {
    pub path: Option<String>,
    pub bytes_written: usize,
    pub format: String,
    pub cancelled: bool,
}

pub fn export_document(
    markdown: &str,
    file_path_hint: &str,
    format: ExportFormat,
) -> Result<ExportDocumentResponse, String> {
    let suggested_file_name = suggested_export_file_name(file_path_hint, format);
    let destination = pick_destination_path(&suggested_file_name, format)?;

    let Some(destination_path) = destination else {
        return Ok(ExportDocumentResponse {
            path: None,
            bytes_written: 0,
            format: format.as_str().to_string(),
            cancelled: true,
        });
    };

    let normalized_destination = ensure_extension(destination_path, format.default_extension());
    let bytes = match format {
        ExportFormat::Html => render_markdown_html(markdown).into_bytes(),
        ExportFormat::Pdf => render_pdf_bytes(markdown),
    };

    if let Some(parent_directory) = normalized_destination.parent() {
        fs::create_dir_all(parent_directory)
            .map_err(|error| format!("Failed to create export directory: {error}"))?;
    }

    fs::write(&normalized_destination, &bytes)
        .map_err(|error| format!("Failed to write export file: {error}"))?;

    Ok(ExportDocumentResponse {
        path: Some(normalized_destination.to_string_lossy().into_owned()),
        bytes_written: bytes.len(),
        format: format.as_str().to_string(),
        cancelled: false,
    })
}

fn pick_destination_path(file_name: &str, format: ExportFormat) -> Result<Option<PathBuf>, String> {
    let mut dialog = rfd::FileDialog::new();
    dialog = dialog.set_file_name(file_name).add_filter(
        format.dialog_filter_name(),
        format.dialog_filter_extensions(),
    );

    Ok(dialog.save_file())
}

fn suggested_export_file_name(file_path_hint: &str, format: ExportFormat) -> String {
    let path = Path::new(file_path_hint);
    let fallback_stem = "document";
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(fallback_stem);

    format!("{stem}.{}", format.default_extension())
}

fn ensure_extension(path: PathBuf, extension: &str) -> PathBuf {
    let already_matches = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.eq_ignore_ascii_case(extension))
        .unwrap_or(false);

    if already_matches {
        path
    } else {
        path.with_extension(extension)
    }
}

fn render_markdown_html(markdown: &str) -> String {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_FOOTNOTES);

    let parser = Parser::new_ext(markdown, options);
    let mut html_fragment = String::new();
    html::push_html(&mut html_fragment, parser);

    format!(
        "<!doctype html>\
<html lang=\"en\">\
<head>\
<meta charset=\"utf-8\" />\
<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\
<title>rorschach.md Export</title>\
<style>\
body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f1720; margin: 2rem; line-height: 1.55; }}\
h1, h2, h3, h4, h5, h6 {{ line-height: 1.25; margin-top: 1.4em; }}\
pre {{ background: #0f1720; color: #e2ebf7; padding: 0.75rem; border-radius: 0.5rem; overflow-x: auto; }}\
code {{ font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }}\
table {{ border-collapse: collapse; width: 100%; margin: 1rem 0; }}\
th, td {{ border: 1px solid #cbd5e1; padding: 0.45rem; text-align: left; }}\
blockquote {{ border-left: 4px solid #94a3b8; margin: 0.8rem 0; padding-left: 0.8rem; color: #334155; }}\
</style>\
</head>\
<body>{html_fragment}</body>\
</html>"
    )
}

fn render_pdf_bytes(markdown: &str) -> Vec<u8> {
    let html_document = render_markdown_html(markdown);
    let plain_text = html_to_plain_text(&html_document);
    build_simple_pdf(&plain_text)
}

fn html_to_plain_text(source: &str) -> String {
    let mut normalized = source
        .replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("<br />", "\n")
        .replace("</p>", "\n")
        .replace("</li>", "\n")
        .replace("</tr>", "\n")
        .replace("</h1>", "\n")
        .replace("</h2>", "\n")
        .replace("</h3>", "\n")
        .replace("</h4>", "\n")
        .replace("</h5>", "\n")
        .replace("</h6>", "\n")
        .replace("</blockquote>", "\n")
        .replace("</pre>", "\n")
        .replace("<li>", "• ");

    let mut result = String::new();
    let mut in_tag = false;
    for character in normalized.chars() {
        match character {
            '<' => {
                in_tag = true;
            }
            '>' => {
                in_tag = false;
            }
            _ => {
                if !in_tag {
                    result.push(character);
                }
            }
        }
    }

    normalized.clear();
    let decoded = result
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'");

    let mut compacted = String::new();
    let mut previous_was_newline = false;
    for line in decoded.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            if !previous_was_newline && !compacted.is_empty() {
                compacted.push('\n');
                previous_was_newline = true;
            }
            continue;
        }

        compacted.push_str(trimmed);
        compacted.push('\n');
        previous_was_newline = false;
    }

    compacted.trim().to_string()
}

fn escape_pdf_text(line: &str) -> String {
    let mut escaped = String::with_capacity(line.len());
    for character in line.chars() {
        match character {
            '\\' => escaped.push_str("\\\\"),
            '(' => escaped.push_str("\\("),
            ')' => escaped.push_str("\\)"),
            '\t' => escaped.push(' '),
            _ if character.is_control() => escaped.push(' '),
            _ => escaped.push(character),
        }
    }
    escaped
}

fn wrap_lines(content: &str, max_chars: usize) -> Vec<String> {
    let mut wrapped = Vec::new();

    for original_line in content.lines() {
        let mut line = original_line.trim_end().to_string();
        if line.is_empty() {
            wrapped.push(String::new());
            continue;
        }

        while line.chars().count() > max_chars {
            let mut split_at = max_chars;
            let mut current_count = 0usize;
            for (index, character) in line.char_indices() {
                current_count += 1;
                if current_count > max_chars {
                    break;
                }
                if character.is_whitespace() {
                    split_at = current_count;
                }
                if current_count == max_chars {
                    break;
                }
                if index + character.len_utf8() >= line.len() {
                    split_at = current_count;
                    break;
                }
            }

            let split_byte_index = line
                .char_indices()
                .nth(split_at)
                .map(|(index, _)| index)
                .unwrap_or(line.len());

            let head = line[..split_byte_index].trim_end().to_string();
            let tail = line[split_byte_index..].trim_start().to_string();
            if !head.is_empty() {
                wrapped.push(head);
            }
            line = tail;
            if line.is_empty() {
                break;
            }
        }

        if !line.is_empty() {
            wrapped.push(line);
        }
    }

    if wrapped.is_empty() {
        wrapped.push(String::new());
    }

    wrapped
}

fn build_simple_pdf(content: &str) -> Vec<u8> {
    const PAGE_WIDTH: i32 = 612;
    const PAGE_HEIGHT: i32 = 792;
    const MARGIN: i32 = 54;
    const FONT_SIZE: i32 = 12;
    const LINE_HEIGHT: i32 = 14;
    const MAX_CHARS_PER_LINE: usize = 92;

    let lines = wrap_lines(content, MAX_CHARS_PER_LINE);
    let lines_per_page = ((PAGE_HEIGHT - (MARGIN * 2)) / LINE_HEIGHT).max(1) as usize;
    let paged_lines: Vec<&[String]> = lines.chunks(lines_per_page).collect();
    let page_count = paged_lines.len().max(1);

    let mut objects: Vec<String> = Vec::new();
    objects.push("<< /Type /Catalog /Pages 2 0 R >>".to_string());
    objects.push(String::new());
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string());

    let mut page_ids: Vec<usize> = Vec::with_capacity(page_count);
    for _ in 0..page_count {
        let page_id = objects.len() + 1;
        let content_id = objects.len() + 2;
        page_ids.push(page_id);
        objects.push(format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {PAGE_WIDTH} {PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R >> >> /Contents {content_id} 0 R >>"
        ));
        objects.push(String::new());
    }

    let mut kids_list = String::new();
    for page_id in &page_ids {
        if !kids_list.is_empty() {
            kids_list.push(' ');
        }
        kids_list.push_str(&format!("{page_id} 0 R"));
    }
    objects[1] = format!("<< /Type /Pages /Count {page_count} /Kids [{kids_list}] >>");

    for (page_index, page_lines) in paged_lines.iter().enumerate() {
        let content_object_index = 4 + (page_index * 2);
        let mut stream = String::new();
        stream.push_str("BT\n");
        stream.push_str(&format!("/F1 {FONT_SIZE} Tf\n"));
        stream.push_str(&format!("{LINE_HEIGHT} TL\n"));
        stream.push_str(&format!("{MARGIN} {} Td\n", PAGE_HEIGHT - MARGIN));

        let mut wrote_first_line = false;
        for line in *page_lines {
            if wrote_first_line {
                stream.push_str("T*\n");
            }
            stream.push('(');
            stream.push_str(&escape_pdf_text(line));
            stream.push_str(") Tj\n");
            wrote_first_line = true;
        }
        stream.push_str("ET\n");

        let stream_len = stream.len();
        objects[content_object_index] =
            format!("<< /Length {stream_len} >>\nstream\n{stream}endstream");
    }

    let mut pdf_bytes = Vec::<u8>::new();
    pdf_bytes.extend_from_slice(b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    let mut offsets: Vec<usize> = Vec::with_capacity(objects.len() + 1);
    offsets.push(0);

    for (index, object) in objects.iter().enumerate() {
        offsets.push(pdf_bytes.len());
        let object_number = index + 1;
        let object_text = format!("{object_number} 0 obj\n{object}\nendobj\n");
        pdf_bytes.extend_from_slice(object_text.as_bytes());
    }

    let xref_start = pdf_bytes.len();
    let xref_header = format!("xref\n0 {}\n", objects.len() + 1);
    pdf_bytes.extend_from_slice(xref_header.as_bytes());
    pdf_bytes.extend_from_slice(b"0000000000 65535 f \n");
    for offset in offsets.iter().skip(1) {
        let line = format!("{offset:010} 00000 n \n");
        pdf_bytes.extend_from_slice(line.as_bytes());
    }

    let trailer = format!(
        "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref_start}\n%%EOF\n",
        objects.len() + 1
    );
    pdf_bytes.extend_from_slice(trailer.as_bytes());

    pdf_bytes
}

#[cfg(test)]
mod tests {
    use super::{build_simple_pdf, render_markdown_html, ExportFormat};

    #[test]
    fn html_export_contains_rendered_elements() {
        let html = render_markdown_html("# rorschach.md\n\n- item one\n- item two\n");
        assert!(html.contains("<h1>rorschach.md</h1>"));
        assert!(html.contains("<li>item one</li>"));
    }

    #[test]
    fn pdf_export_is_non_empty_pdf_document() {
        let bytes = build_simple_pdf("rorschach.md export smoke test");
        assert!(bytes.len() > 64);
        assert!(bytes.starts_with(b"%PDF-1.4"));
        assert!(bytes.ends_with(b"%%EOF\n"));
    }

    #[test]
    fn export_format_parser_rejects_unknown_formats() {
        let parsed = ExportFormat::try_from("docx");
        assert!(parsed.is_err());
    }
}
