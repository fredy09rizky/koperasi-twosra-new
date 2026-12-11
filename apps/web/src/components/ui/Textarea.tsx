import type { TextareaHTMLAttributes } from 'react';
import { controlClass } from './control-class';

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
	invalid?: boolean;
};

export function Textarea({ invalid = false, className, rows = 3, ...rest }: TextareaProps) {
	return (
		<textarea
			rows={rows}
			aria-invalid={invalid || undefined}
			className={controlClass(invalid, `py-2 leading-snug ${className ?? ''}`)}
			{...rest}
		/>
	);
}
