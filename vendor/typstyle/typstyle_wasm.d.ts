/* tslint:disable */
/* eslint-disable */
export interface Config {
    /**
     * Number of spaces to use for each indentation level.
     */
    tab_spaces: number,
    /**
     * Maximum width of each line.
     */
    max_width: number,
    /**
     * Maximum number of consecutive blank lines allowed.
     */
    blank_lines_upper_bound: number,
    /**
     * When `true`, consecutive whitespace in markup is collapsed into a single space.
     */
    collapse_markup_spaces: boolean,
    /**
     * When `true`, import items are sorted alphabetically.
     */
    reorder_import_items: boolean,
    /**
     * Policy for generated line breaks. Literal source text is preserved.
     */
    line_ending: "lf" | "crlf" | "preserve",
    /**
     * Text wrapping mode for markup.
     */
    wrap_mode: "none" | "fill" | "sentence" | "fill-sentence",
    /**
     * Math formatting policy.
     */
    math_formatting: "full" | "unaligned" | "preserve",
}


/**
 * The result of formatting a range within content.
 */
export class FormatRangeResult {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * End UTF-16 code unit index of the actual formatted range
     */
    end: number;
    /**
     * Start UTF-16 code unit index of the actual formatted range
     */
    start: number;
    /**
     * The formatted text for the range
     */
    text: string;
}

/**
 * Formats the content using the provided configuration.
 */
export function format(text: string, config: Partial<Config>): string;

/**
 * Get the pretty IR for the content.
 */
export function format_ir(text: string, config: Partial<Config>): string;

/**
 * Formats a specific range within the content using the provided configuration.
 * The `start` and `end` parameters are UTF-16 code unit indices, matching JavaScript string indexing.
 * Returns the formatted text and the actual UTF-16 range that was formatted.
 *
 * The returned [`FormatRangeResult`] contains the formatted text for the specified range,
 * along with the start and end indices (UTF-16) of the formatted region. These indices
 * can be used directly with JavaScript string methods such as `slice` or `substring`
 * to replace or extract the corresponding part of the original string.
 */
export function format_range(text: string, start: number, end: number, config: Partial<Config>): FormatRangeResult;

/**
 * Gets the IR (Intermediate Representation) of a specific range within the content.
 * Takes UTF-16 code unit indices and returns the IR of the actual range.
 */
export function format_range_ir(text: string, start: number, end: number, config: Partial<Config>): string;

/**
 * Gets the AST representation of a specific range within the content.
 * Takes UTF-16 code unit indices and returns the AST of the actual range.
 */
export function get_range_ast(text: string, start: number, end: number): string;

/**
 * Parses the content and returns its AST.
 */
export function parse(text: string): string;

/**
 * Parses the content and returns its AST along with span mappings.
 * Returns a JS object: { text: string, mapping: SpanMapping[] }
 */
export function parse_with_mapping(text: string): any;

/**
 * Initializes the module, installing a panic hook for readable panics if enabled.
 */
export function run(): void;
