import type { InputHTMLAttributes } from 'react';
import { controlClass } from './control-class';

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
	invalid?: boolean;
};

export function Input({ invalid = false, className, type = 'text', ...rest }: InputProps) {
	return (
		<input
			type={type}
			aria-invalid={invalid || undefined}
			className={controlClass(invalid, className)}
			{...rest}
		/>
	);
}
